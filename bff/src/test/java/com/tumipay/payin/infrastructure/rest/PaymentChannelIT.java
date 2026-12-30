package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.application.CreateResult;
import com.tumipay.payin.domain.InvalidTransitionException;
import com.tumipay.payin.domain.PayinEvent;
import java.io.IOException;
import java.math.BigInteger;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** The channel over real HTTP, with its normal heartbeat. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class PaymentChannelIT {

  @Autowired JdbcClient jdbc;
  @Autowired CreatePayin createPayin;
  @Autowired ApplyPayinEvent applyPayinEvent;
  @LocalServerPort int port;

  private CreateResult order;

  @BeforeEach
  void createOrder() {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
    order = createOrder("1");
  }

  @Test
  @DisplayName("[F2 5.1] [F2 5.3] [F2 5.6] opens without a session and sends the current view")
  void sendsTheCurrentView() throws Exception {
    assignAddress(order.payinId());

    try (ChannelClient channel = ChannelClient.open(port, order.linkToken())) {
      assertThat(channel.status()).isEqualTo(200);
      assertThat(channel.headers().firstValue("Content-Type").orElseThrow())
          .startsWith("text/event-stream");
      assertThat(channel.headers().firstValue("Referrer-Policy")).contains("no-referrer");
      assertThat(channel.headers().allValues("Set-Cookie"))
          .noneMatch(cookie -> cookie.startsWith("JSESSIONID"));

      ChannelClient.Message first = channel.nextPayment();

      assertThat(first.id()).isEqualTo("2");
      assertThat(first.json().get("version").asInt()).isEqualTo(2);
      // The same as the GET, except for the time of each answer.
      assertThat(withoutServerTime(first.json())).isEqualTo(withoutServerTime(restView()));
      assertThat(first.json().get("payment_uri").asString()).startsWith("ethereum:0x");
    }
  }

  @Test
  @DisplayName("[F2 5.2] an unknown token gets 404 PAYIN_NOT_FOUND as JSON")
  void rejectsAnUnknownToken() throws Exception {
    try (HttpClient http = HttpClient.newHttpClient()) {
      HttpResponse<String> response =
          http.send(
              ChannelClient.request(port, "unknown-token"), HttpResponse.BodyHandlers.ofString());

      assertThat(response.statusCode()).isEqualTo(404);
      assertThat(response.headers().firstValue("Content-Type").orElseThrow())
          .startsWith("application/json");
      assertThat(new ObjectMapper().readTree(response.body()).get("code").asString())
          .isEqualTo("PAYIN_NOT_FOUND");
      assertThat(response.body()).doesNotContain("unknown-token");
    }
  }

  @Test
  @DisplayName("[F2 5.4] [F2 5.6] sends each change to every channel of that order, and to no other")
  void sendsEachChangeToEveryChannelOfTheOrder() throws Exception {
    CreateResult other = createOrder("2");

    try (ChannelClient one = ChannelClient.open(port, order.linkToken());
        ChannelClient two = ChannelClient.open(port, order.linkToken());
        ChannelClient unrelated = ChannelClient.open(port, other.linkToken())) {
      for (ChannelClient channel : List.of(one, two, unrelated)) {
        assertThat(channel.nextPayment().id()).isEqualTo("1");
      }

      assignAddress(order.payinId());
      for (ChannelClient channel : List.of(one, two)) {
        ChannelClient.Message update = channel.nextPayment();
        assertThat(update.id()).isEqualTo("2");
        assertThat(update.json().get("version").asInt()).isEqualTo(2);
        assertThat(update.json().get("status").asString()).isEqualTo("AWAITING_PAYMENT");
      }

      detect(order.payinId(), "0xhash");
      for (ChannelClient channel : List.of(one, two)) {
        assertThat(channel.nextPayment().json().get("status").asString()).isEqualTo("DETECTED");
      }

      // Its first update is its own change: the ones of the other order never reached it.
      assignAddress(other.payinId());
      assertThat(unrelated.nextPayment().json().get("reference"))
          .isEqualTo(restView(other.linkToken()).get("reference"));
    }
  }

  @Test
  @DisplayName("[F2 5.5] sends nothing if the change is rejected or rolled back")
  void sendsNothingIfTheChangeIsNotStored() throws Exception {
    UUID id = order.payinId();
    assignAddress(id);
    try (ChannelClient channel = ChannelClient.open(port, order.linkToken())) {
      channel.nextPayment();

      assertThatThrownBy(() -> applyPayinEvent.apply(id, new PayinEvent.Settled()))
          .isInstanceOf(InvalidTransitionException.class);
      // Its version is already taken in the history, so the database rejects the change.
      jdbc.sql("INSERT INTO payin_status_history VALUES (?, 3, 'CREATED', now())")
          .param(id)
          .update();
      assertThatThrownBy(() -> detect(id, "0xrolledback")).isInstanceOf(DataAccessException.class);
      jdbc.sql("DELETE FROM payin_status_history WHERE version = 3").update();

      detect(id, "0xstored");
      ChannelClient.Message next = channel.nextPayment();
      assertThat(next.id()).isEqualTo("3");
      assertThat(next.json().get("tx_hash").asString()).isEqualTo("0xstored");
    }
  }

  @Test
  @DisplayName("[F2 5.7] no message has payer data, payin_id, client_order_id or the token")
  void hidesPrivateData() throws Exception {
    try (ChannelClient channel = ChannelClient.open(port, order.linkToken())) {
      ChannelClient.Message first = channel.nextPayment();
      assignAddress(order.payinId());
      ChannelClient.Message update = channel.nextPayment();

      for (ChannelClient.Message message : List.of(first, update)) {
        assertThat(message.json().propertyNames())
            .containsExactlyInAnyOrderElementsOf(restView().propertyNames());
        assertThat(message.data())
            .doesNotContain(
                order.payinId().toString(),
                "private-order-1",
                "900123456",
                "Payer Private",
                "private@example.com",
                order.linkToken());
      }
    }
  }

  @Test
  @DisplayName("[F2 5.8] stays open after 35 seconds, with a named heartbeat every 15")
  void staysOpenWithHeartbeats() throws Exception {
    try (ChannelClient channel = ChannelClient.open(port, order.linkToken())) {
      channel.nextPayment();
      long opened = System.nanoTime();

      Instant first = heartbeatTime(channel);
      Instant second = heartbeatTime(channel);
      assertThat(Duration.between(first, second))
          .isBetween(Duration.ofSeconds(14), Duration.ofSeconds(16));

      Thread.sleep(Duration.ofSeconds(36).minusNanos(System.nanoTime() - opened));
      assertThat(channel.ended()).isFalse();
      assignAddress(order.payinId());
      assertThat(channel.nextPayment().id()).isEqualTo("2");
    }
  }

  @Test
  @DisplayName("[F2 11.4] opening and rejecting a channel does not log the token")
  void doesNotLogTheToken(CapturedOutput output) throws Exception {
    try (ChannelClient channel = ChannelClient.open(port, order.linkToken())) {
      channel.nextPayment();
    }
    rejectsAnUnknownToken();

    assertThat(output.getAll()).doesNotContain(order.linkToken(), "unknown-token");
  }

  private static Instant heartbeatTime(ChannelClient channel) throws InterruptedException {
    ChannelClient.Message heartbeat = channel.next("heartbeat", Duration.ofSeconds(17));
    assertThat(heartbeat.id()).isNull();
    assertThat(heartbeat.json().propertyNames()).containsExactly("server_time");
    return Instant.parse(heartbeat.json().get("server_time").asString());
  }

  private CreateResult createOrder(String number) {
    return createPayin.create(
        "demo-merchant",
        "key-" + number,
        new CreatePayinCommand(
            "private-order-" + number,
            "125500000",
            "USDC",
            "POLYGON",
            "CO",
            new CreatePayinCommand.Payer("CC", "900123456", "Payer Private", "private@example.com"),
            null,
            30,
            null,
            null));
  }

  private void assignAddress(UUID id) {
    applyPayinEvent.apply(id, new PayinEvent.AddressAssigned("0xdeposit"));
  }

  private void detect(UUID id, String hash) {
    applyPayinEvent.apply(
        id, new PayinEvent.PaymentDetected(hash, 1L, "0xfrom", new BigInteger("125500000")));
  }

  private JsonNode restView() throws IOException, InterruptedException {
    return restView(order.linkToken());
  }

  private JsonNode restView(String token) throws IOException, InterruptedException {
    try (HttpClient http = HttpClient.newHttpClient()) {
      URI uri = URI.create("http://localhost:" + port + "/api/pay/" + token);
      return new ObjectMapper()
          .readTree(
              http.send(HttpRequest.newBuilder(uri).build(), HttpResponse.BodyHandlers.ofString())
                  .body());
    }
  }

  private static JsonNode withoutServerTime(JsonNode view) {
    ((ObjectNode) view).remove("server_time");
    return view;
  }
}
