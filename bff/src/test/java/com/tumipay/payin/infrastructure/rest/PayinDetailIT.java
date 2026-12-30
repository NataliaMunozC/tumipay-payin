package com.tumipay.payin.infrastructure.rest;

import static com.tumipay.payin.infrastructure.rest.ConsoleOrders.MERCHANT;
import static com.tumipay.payin.infrastructure.rest.ConsoleOrders.NOON;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.application.CreateResult;
import com.tumipay.payin.domain.PayinEvent;
import com.tumipay.payin.infrastructure.rest.ConsoleOrders.Reply;
import java.io.IOException;
import java.math.BigInteger;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.yaml.snakeyaml.Yaml;
import tools.jackson.databind.JsonNode;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PayinDetailIT {

  /** More than {@code Long.MAX_VALUE}. */
  private static final String AMOUNT = "100000000000000000000000001";

  private static final String FIRST_HASH = "0x" + "ab".repeat(32);
  private static final String SECOND_HASH = "0x" + "cd".repeat(32);
  private static final String EXPLORER = "https://amoy.polygonscan.com/tx/";

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired CreatePayin createPayin;
  @Autowired ApplyPayinEvent applyPayinEvent;

  private ConsoleOrders orders;

  @BeforeEach
  void emptyTables() {
    orders = new ConsoleOrders(jdbc, mvc);
    orders.clear();
  }

  @Test
  @DisplayName("[F3 4.1] [F3 4.4] returns the data of the order, with the amount as text")
  void returnsTheDataOfTheOrder() throws Exception {
    CreateResult order = createOrder();
    apply(order, new PayinEvent.AddressAssigned("0xdeposit"));
    apply(order, detected(FIRST_HASH, 200, AMOUNT));
    apply(order, new PayinEvent.ConfirmationsAdded(2));

    Reply reply = detail(order.payinId());

    assertThat(reply.status()).isEqualTo(200);
    JsonNode body = reply.body();
    assertThat(body.get("payin_id").asString()).isEqualTo(order.payinId().toString());
    assertThat(body.get("client_order_id").asString()).isEqualTo("order-1");
    assertThat(body.get("reference").asString()).startsWith("PAY-");
    assertThat(body.get("amount").isString()).isTrue();
    assertThat(body.get("amount").asString()).isEqualTo(AMOUNT);
    assertThat(body.get("decimals").asInt()).isEqualTo(6);
    assertThat(body.get("asset").asString()).isEqualTo("USDC");
    assertThat(body.get("network").asString()).isEqualTo("POLYGON");
    assertThat(body.get("status").asString()).isEqualTo("DETECTED");
    assertThat(body.get("hold_reason").isNull()).isTrue();
    assertThat(body.get("version").asInt()).isEqualTo(4);
    assertThat(body.get("confirmations").asInt()).isEqualTo(2);
    assertThat(body.get("required_confirmations").asInt()).isEqualTo(5);
    assertThat(body.get("deposit_address").asString()).isEqualTo("0xdeposit");
    assertThat(body.get("payment_url").asString())
        .isEqualTo("http://localhost:4200/pay/" + order.linkToken());
    Instant createdAt = Instant.parse(body.get("created_at").asString());
    assertThat(createdAt).isBetween(Instant.now().minusSeconds(60), Instant.now().plusSeconds(1));
    assertThat(Instant.parse(body.get("expires_at").asString()))
        .isBetween(createdAt.plusSeconds(30 * 60), createdAt.plusSeconds(31 * 60));
  }

  @Test
  @DisplayName("[F3 4.2] [F3 4.3] keeps every state and every transaction after a reorg")
  void keepsTheHistoryAndTheRevertedTransactions() throws Exception {
    CreateResult order = createOrder();
    apply(order, new PayinEvent.AddressAssigned("0xdeposit"));
    // The reverted one has the lowest block and hash: only being current can put the other first.
    apply(order, detected(FIRST_HASH, 100, AMOUNT));
    apply(order, new PayinEvent.ConfirmationsAdded(1));
    apply(order, new PayinEvent.Reorged());
    apply(order, detected(SECOND_HASH, 9_000_000_000L, "7"));
    apply(order, new PayinEvent.ConfirmationsAdded(3));

    JsonNode body = detail(order.payinId()).body();

    assertThat(body.get("history").valueStream())
        .extracting(change -> change.get("status").asString())
        .containsExactly(
            "CREATED", "AWAITING_PAYMENT", "DETECTED", "AWAITING_PAYMENT", "DETECTED");
    List<Instant> dates =
        body.get("history")
            .valueStream()
            .map(change -> Instant.parse(change.get("changed_at").asString()))
            .toList();
    assertThat(dates).isSorted();
    assertThat(dates.getFirst()).isEqualTo(Instant.parse(body.get("created_at").asString()));

    assertThat(body.get("confirmations").asInt()).isEqualTo(3);
    assertThat(body.get("transactions").size()).isEqualTo(2);
    JsonNode current = body.get("transactions").get(0);
    assertThat(current.get("tx_hash").asString()).isEqualTo(SECOND_HASH);
    assertThat(current.get("block").asLong()).isEqualTo(9_000_000_000L);
    assertThat(current.get("from_address").asString()).isEqualTo("0xpayer");
    assertThat(current.get("amount").isString()).isTrue();
    assertThat(current.get("amount").asString()).isEqualTo("7");
    assertThat(current.get("confirmations").asInt()).isEqualTo(3);
    assertThat(current.get("reverted").asBoolean()).isFalse();
    assertThat(current.get("explorer_url").asString()).isEqualTo(EXPLORER + SECOND_HASH);
    JsonNode reverted = body.get("transactions").get(1);
    assertThat(reverted.get("tx_hash").asString()).isEqualTo(FIRST_HASH);
    assertThat(reverted.get("amount").asString()).isEqualTo(AMOUNT);
    assertThat(reverted.get("reverted").asBoolean()).isTrue();
    assertThat(reverted.get("explorer_url").asString()).isEqualTo(EXPLORER + FIRST_HASH);
  }

  @Test
  @DisplayName("[F3 4.1] an order just created has no address, expiration or transactions")
  void returnsAnOrderJustCreated() throws Exception {
    JsonNode body = detail(createOrder().payinId()).body();

    assertThat(body.get("status").asString()).isEqualTo("CREATED");
    assertThat(body.get("version").asInt()).isEqualTo(1);
    assertThat(body.get("confirmations").asInt()).isZero();
    assertThat(body.get("deposit_address").isNull()).isTrue();
    assertThat(body.get("expires_at").isNull()).isTrue();
    assertThat(body.get("transactions").size()).isZero();
    assertThat(body.get("history").size()).isEqualTo(1);
  }

  @Test
  @DisplayName("[F3 4.5] an order under review has its reason")
  void returnsTheHoldReason() throws Exception {
    CreateResult order = createOrder();
    apply(order, new PayinEvent.AddressAssigned("0xdeposit"));
    apply(order, detected(FIRST_HASH, 100, "1"));
    apply(order, new PayinEvent.ConfirmationsAdded(5));

    JsonNode body = detail(order.payinId()).body();

    assertThat(body.get("status").asString()).isEqualTo("ON_HOLD");
    assertThat(body.get("hold_reason").asString()).isEqualTo("UNDERPAID");
  }

  @Test
  @DisplayName("[F3 4.6] has exactly the fields of the contract, and no data of the payer")
  void hidesTheDataOfThePayer() throws Exception {
    CreateResult order = createOrder();
    apply(order, new PayinEvent.AddressAssigned("0xdeposit"));
    apply(order, detected(FIRST_HASH, 100, AMOUNT));

    JsonNode body = detail(order.payinId()).body();

    assertThat(body.propertyNames())
        .containsExactlyInAnyOrderElementsOf(contractFields("PayinDetail"));
    assertThat(body.get("history").get(0).propertyNames())
        .containsExactlyInAnyOrderElementsOf(contractFields("StatusChange"));
    assertThat(body.get("transactions").get(0).propertyNames())
        .containsExactlyInAnyOrderElementsOf(contractFields("PayinTransaction"));
    assertThat(body.toString())
        .contains("order-1")
        .doesNotContain(
            "Zulema Privada", "zulema@example.com", "99887766", "Nota privada", "private-webhook");
  }

  @ParameterizedTest
  @ValueSource(strings = {"abc", "01890a5d-ac96-774b-bcce-b302099a8057", "a'b"})
  @DisplayName("[F3 4.7] an unknown or malformed id gets 404 PAYIN_NOT_FOUND")
  void rejectsAnUnknownId(String id) throws Exception {
    createOrder();

    expectNotFound(detail(id));
  }

  @Test
  @DisplayName("[F3 4.7] [F3 7.2] an order of another merchant gets the same 404")
  void hidesTheOrdersOfOtherMerchants() throws Exception {
    UUID other = orders.add("other-merchant", "order-1", "CREATED", "USDC", "POLYGON", NOON);
    UUID own = orders.add(MERCHANT, "order-2", "CREATED", "USDC", "POLYGON", NOON);

    expectNotFound(detail(other));
    assertThat(detail(own).status()).isEqualTo(200);
  }

  @Test
  @DisplayName("[F3 7.1] without a session, 401")
  void needsASession() throws Exception {
    UUID id = createOrder().payinId();

    assertThat(mvc.perform(get("/api/payins/{id}", id)).andReturn().getResponse().getStatus())
        .isEqualTo(401);
  }

  private static void expectNotFound(Reply reply) {
    assertThat(reply.status()).isEqualTo(404);
    assertThat(reply.body().propertyNames())
        .containsExactlyInAnyOrder("code", "trace_id");
    assertThat(reply.body().get("code").asString()).isEqualTo("PAYIN_NOT_FOUND");
  }

  private Reply detail(Object id) throws Exception {
    return orders.send(get("/api/payins/{id}", id));
  }

  private CreateResult createOrder() {
    return createPayin.create(
        MERCHANT,
        "key-1",
        new CreatePayinCommand(
            "order-1",
            AMOUNT,
            "USDC",
            "POLYGON",
            "CO",
            new CreatePayinCommand.Payer(
                "CC", "99887766", "Zulema Privada", "zulema@example.com"),
            "Nota privada",
            30,
            "https://example.com/private-webhook",
            null));
  }

  private void apply(CreateResult order, PayinEvent event) {
    applyPayinEvent.apply(order.payinId(), event);
  }

  private static PayinEvent detected(String hash, long block, String amount) {
    return new PayinEvent.PaymentDetected(hash, block, "0xpayer", new BigInteger(amount));
  }

  @SuppressWarnings("unchecked")
  private static Set<String> contractFields(String name) throws IOException {
    Map<String, Object> contract =
        new Yaml().load(Files.readString(Path.of("..", "contracts", "openapi.yaml")));
    var components = (Map<String, Object>) contract.get("components");
    var schemas = (Map<String, Object>) components.get("schemas");
    var schema = (Map<String, Object>) schemas.get(name);
    return ((Map<String, Object>) schema.get("properties")).keySet();
  }
}
