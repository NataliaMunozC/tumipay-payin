package com.tumipay.payin.infrastructure.rest;

import static com.tumipay.payin.infrastructure.rest.ConsoleOrders.MERCHANT;
import static com.tumipay.payin.infrastructure.rest.ConsoleOrders.NOON;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.infrastructure.rest.ConsoleOrders.Reply;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PayinListIT {

  private static final String HASH = "0x" + "ab".repeat(32);
  private static final String OTHER_HASH = "0x" + "cd".repeat(32);

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;

  private ConsoleOrders orders;

  @BeforeEach
  void emptyTables() {
    orders = new ConsoleOrders(jdbc, mvc);
    orders.clear();
  }

  @Test
  @DisplayName("[F3 2.1] returns the data of each order, with the amount as text")
  void returnsTheDataOfEachOrder() throws Exception {
    UUID id = orders.add("order-1", NOON);
    orders.addTransaction(id, HASH, 3, false);

    Reply reply = orders.list();

    assertThat(reply.status()).isEqualTo(200);
    assertThat(reply.body().propertyNames())
        .containsExactlyInAnyOrder("items", "next_after", "previous_before", "server_time");
    assertThat(Instant.parse(reply.body().get("server_time").asString()))
        .isBetween(Instant.now().minusSeconds(60), Instant.now().plusSeconds(1));
    JsonNode item = reply.body().get("items").get(0);
    assertThat(item.propertyNames())
        .containsExactlyInAnyOrder(
            "payin_id", "client_order_id", "amount", "decimals", "asset", "network", "status",
            "hold_reason", "confirmations", "required_confirmations", "created_at");
    assertThat(item.get("payin_id").asString()).isEqualTo(id.toString());
    assertThat(item.get("client_order_id").asString()).isEqualTo("order-1");
    assertThat(item.get("amount").isString()).isTrue();
    assertThat(item.get("amount").asString()).isEqualTo("1250500000");
    assertThat(item.get("decimals").asInt()).isEqualTo(6);
    assertThat(item.get("asset").asString()).isEqualTo("USDC");
    assertThat(item.get("network").asString()).isEqualTo("POLYGON");
    assertThat(item.get("status").asString()).isEqualTo("AWAITING_PAYMENT");
    assertThat(item.get("hold_reason").isNull()).isTrue();
    assertThat(item.get("confirmations").asInt()).isEqualTo(3);
    assertThat(item.get("required_confirmations").asInt()).isEqualTo(5);
    assertThat(item.get("created_at").asString()).isEqualTo("2026-12-30T12:00:00Z");
  }

  @ParameterizedTest
  @CsvSource({
    "status, SETTLED, settled",
    "asset, USDT, usdt",
    "network, ETHEREUM, ethereum",
  })
  @DisplayName("[F3 3.1] filters by state, asset and network")
  void filtersByOneValue(String name, String value, String expected) throws Exception {
    orders.add("other", NOON);
    orders.add(MERCHANT, "settled", "SETTLED", "USDC", "POLYGON", NOON);
    orders.add(MERCHANT, "usdt", "CREATED", "USDT", "POLYGON", NOON);
    orders.add(MERCHANT, "ethereum", "CREATED", "USDC", "ETHEREUM", NOON);

    Reply reply = orders.list(name, value);

    assertThat(reply.body().get("items").valueStream())
        .extracting(item -> item.get("client_order_id").asString())
        .containsExactly(expected);
  }

  @Test
  @DisplayName("[F3 3.5] the start of the range is included and the end is excluded")
  void filtersByDate() throws Exception {
    Instant from = Instant.parse("2026-12-30T05:00:00Z");
    Instant to = Instant.parse("2026-12-31T05:00:00Z");
    orders.add("before", from.minusMillis(1));
    UUID first = orders.add("first", from);
    UUID last = orders.add("last", to.minusMillis(1));
    orders.add("after", to);

    assertThat(orders.list("created_from", from.toString(), "created_to", to.toString()).ids())
        .containsExactly(last.toString(), first.toString());
  }

  @Test
  @DisplayName("[F3 3.1] an order must match every filter")
  void combinesTheFilters() throws Exception {
    UUID match = orders.add(MERCHANT, "match", "SETTLED", "USDT", "ETHEREUM", NOON);
    orders.add(MERCHANT, "state", "CREATED", "USDT", "ETHEREUM", NOON);
    orders.add(MERCHANT, "asset", "SETTLED", "USDC", "ETHEREUM", NOON);
    orders.add(MERCHANT, "network", "SETTLED", "USDT", "POLYGON", NOON);
    orders.add(MERCHANT, "date", "SETTLED", "USDT", "ETHEREUM", NOON.minusSeconds(3600));
    String[] filters = {
      "status", "SETTLED", "asset", "USDT", "network", "ETHEREUM",
      "created_from", NOON.toString(), "created_to", NOON.plusSeconds(1).toString()
    };

    assertThat(orders.list(filters).ids()).containsExactly(match.toString());

    String[] withSearch = java.util.Arrays.copyOf(filters, filters.length + 2);
    withSearch[filters.length] = "q";
    withSearch[filters.length + 1] = "state";
    assertThat(orders.list(withSearch).ids()).isEmpty();
  }

  @Test
  @DisplayName("[F3 3.2] finds an order by its exact identifiers and hashes, not by a part")
  void searchesByExactText() throws Exception {
    UUID id = orders.add("order-1", NOON);
    orders.addTransaction(id, HASH, 1, true);
    orders.addTransaction(id, OTHER_HASH, 1, false);
    orders.add("order-10", NOON);

    for (String text : new String[] {id.toString(), "order-1", "PAY-order-1", HASH, OTHER_HASH}) {
      assertThat(orders.list("q", text).ids()).as(text).containsExactly(id.toString());
    }
    for (String part : new String[] {"order", id.toString().substring(0, 8), "PAY-", "0xab"}) {
      assertThat(orders.list("q", part).ids()).as(part).isEmpty();
    }
  }

  @ParameterizedTest
  @CsvSource({"abc", "'a\u0000b'", "%", "'x'' OR 1=1'"})
  @DisplayName("[F3 3.2] (adjustment) a text that matches nothing gives an empty list, not an error")
  void anyTextIsValid(String text) throws Exception {
    orders.add("order-1", NOON);

    Reply reply = orders.list("q", text);

    assertThat(reply.status()).isEqualTo(200);
    assertThat(reply.ids()).isEmpty();
  }

  @Test
  @DisplayName("[F3 3.2] (adjustment) payin_id and tx_hash ignore the case, client_order_id does not")
  void ignoresTheCaseOfIdsAndHashes() throws Exception {
    UUID id = orders.add("order-a", NOON);
    orders.addTransaction(id, HASH, 1, false);

    assertThat(orders.list("q", id.toString().toUpperCase(Locale.ROOT)).ids()).hasSize(1);
    assertThat(orders.list("q", "0x" + "AB".repeat(32)).ids()).hasSize(1);
    assertThat(orders.list("q", "ORDER-A").ids()).isEmpty();
  }

  @Test
  @DisplayName("[F3 3.2] (adjustment) an order with two transactions appears once")
  void doesNotRepeatAnOrder() throws Exception {
    UUID id = orders.add("order-1", NOON);
    orders.addTransaction(id, HASH, 1, true);
    orders.addTransaction(id, OTHER_HASH, 1, false);

    assertThat(orders.list("q", HASH).ids()).containsExactly(id.toString());
    assertThat(orders.list().ids()).containsExactly(id.toString());
  }

  @Test
  @DisplayName("[F3 2.1] the confirmations are the ones of the current transaction")
  void showsTheConfirmationsOfTheCurrentTransaction() throws Exception {
    UUID id = orders.add("order-1", NOON);
    orders.addTransaction(id, HASH, 4, true);
    orders.addTransaction(id, OTHER_HASH, 2, false);

    assertThat(orders.list("q", HASH).body().get("items").get(0).get("confirmations").asInt())
        .isEqualTo(2);
  }

  @Test
  @DisplayName("[F3 2.1] the confirmations of a reverted transaction do not count")
  void ignoresTheConfirmationsOfARevertedTransaction() throws Exception {
    UUID id = orders.add("order-1", NOON);
    orders.addTransaction(id, HASH, 4, true);

    assertThat(orders.list().body().get("items").get(0).get("confirmations").asInt()).isZero();
  }

  @ParameterizedTest
  @CsvSource({
    "status, UNKNOWN",
    "status, settled",
    "asset, BTC",
    "network, STELLAR",
    "created_from, 2026-12-30",
    "created_to, yesterday",
    "created_to, +999999999-01-01T00:00:00Z",
  })
  @DisplayName("[F3 3.8] an invalid filter gets 400 with its field")
  void rejectsAnInvalidFilter(String name, String value) throws Exception {
    Reply reply = orders.list(name, value);

    assertThat(reply.status()).isEqualTo(400);
    assertThat(reply.body().get("code").asString()).isEqualTo("VALIDATION_ERROR");
    assertThat(reply.fieldErrors()).containsExactly(name);
  }

  @Test
  @DisplayName("[F3 3.8] after and before cannot go together")
  void rejectsBothPositions() throws Exception {
    String id = orders.add("order-1", NOON).toString();

    Reply reply = orders.list("after", id, "before", id);

    assertThat(reply.status()).isEqualTo(400);
    assertThat(reply.fieldErrors()).containsExactly("after", "before");
  }

  @Test
  @DisplayName("[F3 7.2] never returns the orders of another merchant")
  void ignoresOtherMerchants() throws Exception {
    UUID other = orders.add("other-merchant", "order-1", "CREATED", "USDC", "POLYGON", NOON);
    orders.addTransaction(other, HASH, 1, false);

    assertThat(orders.list().ids()).isEmpty();
    for (String text : new String[] {other.toString(), "order-1", "PAY-order-1", HASH}) {
      assertThat(orders.list("q", text).ids()).as(text).isEmpty();
    }
  }

  @Test
  @DisplayName("[F3 7.1] without a session, 401")
  void needsASession() throws Exception {
    assertThat(mvc.perform(get("/api/payins")).andReturn().getResponse().getStatus())
        .isEqualTo(401);
  }
}
