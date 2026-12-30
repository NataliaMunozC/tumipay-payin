package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.domain.PayinEvent;
import com.tumipay.payin.infrastructure.security.DemoMerchant;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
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
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.ObjectMapper;

/**
 * The channel over real HTTP, with a session. The heartbeat is short, so that a browser that leaves
 * is noticed soon; its normal period is proven by {@link PaymentChannelIT}.
 */
@SpringBootTest(
    webEnvironment = WebEnvironment.RANDOM_PORT,
    properties = "payin.channel.heartbeat=500ms")
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class PayinChannelIT {

  private static final Duration LIMIT = Duration.ofSeconds(5);

  @Autowired JdbcClient jdbc;
  @Autowired CreatePayin createPayin;
  @Autowired ApplyPayinEvent applyPayinEvent;
  @Autowired SsePayinChanges changes;
  @LocalServerPort int port;

  private String cookie;
  private UUID id;

  @BeforeEach
  void createOrderAndSession() throws Exception {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
    id = createOrder(DemoMerchant.INSTANCE.id(), "1");
    cookie = login();
  }

  @Test
  @DisplayName("[F3 6.1] [F3 6.2] sends only the version, when it opens and after each change")
  void sendsTheVersion() throws Exception {
    assignAddress(id);
    // The id of the URL can come in capitals: it is still the same order.
    String typed = id.toString().toUpperCase(Locale.ROOT);

    try (ChannelClient channel = ChannelClient.openPayin(port, typed, cookie)) {
      assertThat(channel.status()).isEqualTo(200);
      assertThat(channel.headers().firstValue("Content-Type").orElseThrow())
          .startsWith("text/event-stream");
      expectVersion(channel, 2);

      applyPayinEvent.apply(id, new PayinEvent.Expired());
      expectVersion(channel, 3);
    }
  }

  @Test
  @DisplayName("[F3 6.1] sends nothing about other orders")
  void ignoresOtherOrders() throws Exception {
    UUID other = createOrder(DemoMerchant.INSTANCE.id(), "2");
    assignAddress(id);

    try (ChannelClient channel = ChannelClient.openPayin(port, id.toString(), cookie)) {
      expectVersion(channel, 2);

      assignAddress(other);
      // Each message travels in its own thread: a leaked one has time to arrive first.
      Thread.sleep(300);
      applyPayinEvent.apply(id, new PayinEvent.Expired());

      // The version 2 of the other order never reached it.
      expectVersion(channel, 3);
    }
  }

  @Test
  @DisplayName("[F3 6.4] sends named heartbeats")
  void sendsHeartbeats() throws Exception {
    try (ChannelClient channel = ChannelClient.openPayin(port, id.toString(), cookie)) {
      ChannelClient.Message heartbeat = channel.next("heartbeat", LIMIT);

      assertThat(heartbeat.id()).isNull();
      assertThat(heartbeat.json().propertyNames()).containsExactly("server_time");
    }
  }

  @Test
  @DisplayName("[F3 6.5] [F3 7.2] an unknown id and an order of another merchant get the same 404")
  void rejectsOtherOrders() throws Exception {
    UUID foreign = createOrder("other-merchant", "1");

    for (String payinId :
        List.of("abc", "01890a5d-ac96-774b-bcce-b302099a8057", foreign.toString())) {
      Answer response = request(payinId, cookie);

      assertThat(response.status()).as(payinId).isEqualTo(404);
      assertThat(new ObjectMapper().readTree(response.body()).get("code").asString())
          .isEqualTo("PAYIN_NOT_FOUND");
    }
    assertThat(changes.openChannels(foreign)).isZero();
  }

  @Test
  @DisplayName("[F3 6.5] without a session, 401")
  void needsASession() throws Exception {
    assertThat(request(id.toString(), "").status()).isEqualTo(401);
  }

  @Test
  @DisplayName("[F3 6.6] releases a browser that leaves, silently, and keeps the others")
  void releasesABrowserThatLeaves(CapturedOutput output) throws Exception {
    try (ChannelClient stays = ChannelClient.openPayin(port, id.toString(), cookie)) {
      expectVersion(stays, 1);
      ChannelClient leaves = ChannelClient.openPayin(port, id.toString(), cookie);
      expectVersion(leaves, 1);
      assertThat(changes.openChannels(id)).isEqualTo(2);

      leaves.close();

      await()
          .atMost(LIMIT)
          .untilAsserted(() -> assertThat(changes.openChannels(id)).isEqualTo(1));
      assignAddress(id);
      expectVersion(stays, 2);
    }

    await().atMost(LIMIT).untilAsserted(() -> assertThat(changes.openChannels(id)).isZero());
    assertThat(output.getAll()).doesNotContain(" ERROR ", " WARN ", "\"ERROR\"", "\"WARN\"");
  }

  private static void expectVersion(ChannelClient channel, int version) throws Exception {
    ChannelClient.Message change = channel.next("change", LIMIT);
    assertThat(change.id()).isEqualTo(String.valueOf(version));
    assertThat(change.data()).isEqualTo("{\"version\":" + version + "}");
  }

  private record Answer(int status, String body) {}

  /** An open channel never ends, so its body is only read if the request was rejected. */
  private Answer request(String payinId, String cookie) throws Exception {
    HttpClient http = HttpClient.newHttpClient();
    try {
      HttpResponse<InputStream> response =
          http.send(
              ChannelClient.payinRequest(port, payinId, cookie),
              HttpResponse.BodyHandlers.ofInputStream());
      boolean opened = response.statusCode() == 200;
      return new Answer(
          response.statusCode(),
          opened ? "" : new String(response.body().readAllBytes(), StandardCharsets.UTF_8));
    } finally {
      http.shutdownNow();
    }
  }

  /** Starts the demo session as the browser does, and returns its cookie. */
  private String login() throws Exception {
    URI uri = URI.create("http://localhost:" + port + "/api/session");
    try (HttpClient http = HttpClient.newHttpClient()) {
      HttpResponse<String> visit =
          http.send(HttpRequest.newBuilder(uri).build(), HttpResponse.BodyHandlers.ofString());
      String xsrf = cookieOf(visit, "XSRF-TOKEN");
      HttpResponse<String> login =
          http.send(
              HttpRequest.newBuilder(uri)
                  .header("Cookie", xsrf)
                  .header("X-XSRF-TOKEN", xsrf.substring(xsrf.indexOf('=') + 1))
                  .POST(HttpRequest.BodyPublishers.noBody())
                  .build(),
              HttpResponse.BodyHandlers.ofString());
      assertThat(login.statusCode()).isEqualTo(204);
      return cookieOf(login, "JSESSIONID");
    }
  }

  private static String cookieOf(HttpResponse<?> response, String name) {
    return response.headers().allValues("Set-Cookie").stream()
        .filter(cookie -> cookie.startsWith(name + "="))
        .map(cookie -> cookie.split(";")[0])
        .findFirst()
        .orElseThrow();
  }

  private UUID createOrder(String merchant, String number) {
    return createPayin
        .create(
            merchant,
            "console-key-" + number,
            new CreatePayinCommand(
                "console-order-" + number,
                "125500000",
                "USDC",
                "POLYGON",
                "CO",
                new CreatePayinCommand.Payer("CC", "1", "Payer", "payer@example.com"),
                null,
                30,
                null,
                null))
        .payinId();
  }

  private void assignAddress(UUID payinId) {
    applyPayinEvent.apply(payinId, new PayinEvent.AddressAssigned("0xdeposit"));
  }
}
