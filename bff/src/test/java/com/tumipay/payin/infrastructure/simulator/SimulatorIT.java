package com.tumipay.payin.infrastructure.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.application.CreateResult;
import com.tumipay.payin.infrastructure.rest.ChannelClient;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.yaml.snakeyaml.Yaml;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("dev")
@Import(TestcontainersConfiguration.class)
class SimulatorIT {

  /** More than {@code Long.MAX_VALUE}. */
  private static final String AMOUNT = "100000000000000000000000001";

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired CreatePayin createPayin;
  @LocalServerPort int port;

  private final ObjectMapper json = new ObjectMapper();
  private UUID id;
  private String token;

  @BeforeEach
  void createOrder() {
    useNewOrder(AMOUNT);
  }

  private void useNewOrder(String amount) {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
    CreateResult order =
        createPayin.create(
            "demo-merchant",
            "key-1",
            new CreatePayinCommand(
                "order-1",
                amount,
                "USDC",
                "ETHEREUM",
                "CO",
                new CreatePayinCommand.Payer("CC", "1", "Payer", "payer@example.com"),
                null,
                30,
                null,
                null));
    id = order.payinId();
    token = order.linkToken();
  }

  @Test
  @DisplayName("[9.1] [9.12] applies one event without a session or XSRF token")
  void appliesOneEventWithoutSessionOrToken() throws Exception {
    MockHttpServletResponse response = send(id, "{\"type\":\"ASSIGN_ADDRESS\"}");

    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(response.getCookie("JSESSIONID")).isNull();
    assertThat(response.getHeader("Referrer-Policy")).isEqualTo("no-referrer");
    assertThat(body(response).propertyNames())
        .containsExactlyInAnyOrderElementsOf(contractFields());
    assertThat(body(response).get("status").asString()).isEqualTo("AWAITING_PAYMENT");
    assertThat(body(response).get("version").asInt()).isEqualTo(2);
    assertThat(body(response).get("confirmations").asInt()).isZero();
  }

  @Test
  @DisplayName("[9.3]–[9.8] walks an order to SETTLED")
  void walksAnOrderToSettled() throws Exception {
    Instant before = Instant.now();
    apply("{\"type\":\"ASSIGN_ADDRESS\"}", "AWAITING_PAYMENT", 2, 0);
    assertThat((String) order().get("deposit_address")).matches("0x[0-9a-f]{40}");
    Instant expiresAt = expiresAt();
    assertThat(expiresAt)
        .isBetween(
            before.plus(Duration.ofMinutes(30)).minusSeconds(1),
            Instant.now().plus(Duration.ofMinutes(30)).plusSeconds(1));

    apply("{\"type\":\"DETECT_PAYMENT\"}", "DETECTED", 3, 0);
    Map<String, Object> transaction = transaction();
    assertThat((String) transaction.get("tx_hash")).matches("0x[0-9a-f]{64}");
    assertThat((String) transaction.get("from_address")).matches("0x[0-9a-f]{40}");
    assertThat((Long) transaction.get("block_number")).isPositive();
    assertThat((BigDecimal) transaction.get("amount")).isEqualByComparingTo(AMOUNT);

    apply("{\"type\":\"ADD_CONFIRMATIONS\",\"count\":5}", "DETECTED", 4, 5);
    assertThat(transaction().get("confirmations")).isEqualTo(5);

    apply("{\"type\":\"ADD_CONFIRMATIONS\",\"count\":100}", "CONFIRMED", 5, 12);
    assertThat(transaction().get("confirmations")).isEqualTo(12);

    apply("{\"type\":\"SETTLE\"}", "SETTLED", 6, 12);
    assertThat(expiresAt()).isEqualTo(expiresAt);
  }

  @Test
  @DisplayName("[9.10] [9.11] stores the version, and a history entry for each state change")
  void storesTheVersionAndTheHistory() throws Exception {
    send(id, "{\"type\":\"ASSIGN_ADDRESS\"}");
    send(id, "{\"type\":\"DETECT_PAYMENT\"}");
    send(id, "{\"type\":\"ADD_CONFIRMATIONS\",\"count\":1}");
    send(id, "{\"type\":\"ADD_CONFIRMATIONS\",\"count\":11}");

    assertThat(order().get("version")).isEqualTo(5);
    assertThat(
            jdbc.sql("SELECT version || ':' || status FROM payin_status_history ORDER BY version")
                .query(String.class)
                .list())
        .containsExactly("1:CREATED", "2:AWAITING_PAYMENT", "3:DETECTED", "5:CONFIRMED");
  }

  @Test
  @DisplayName("[9.11] each history entry has the time of its change")
  void storesTheTimeOfEachChange() throws Exception {
    for (String event :
        List.of(
            "{\"type\":\"ASSIGN_ADDRESS\"}",
            "{\"type\":\"DETECT_PAYMENT\"}",
            "{\"type\":\"ADD_CONFIRMATIONS\",\"count\":12}",
            "{\"type\":\"SETTLE\"}")) {
      // timestamptz keeps microseconds, and rounds what is finer.
      Instant before = Instant.now().truncatedTo(ChronoUnit.MICROS);
      send(id, event);
      Instant after = Instant.now().plus(1, ChronoUnit.MICROS);

      assertThat(latestChange()).isBetween(before, after);
    }
  }

  @Test
  @DisplayName("[9.6] [9.10] simultaneous confirmations are all counted")
  void countsSimultaneousConfirmations() throws Exception {
    send(id, "{\"type\":\"ASSIGN_ADDRESS\"}");
    send(id, "{\"type\":\"DETECT_PAYMENT\"}");
    CountDownLatch start = new CountDownLatch(1);

    try (var pool = Executors.newFixedThreadPool(8)) {
      List<Future<Integer>> results = new ArrayList<>();
      for (int i = 0; i < 12; i++) {
        results.add(
            pool.submit(
                () -> {
                  start.await();
                  return send(id, "{\"type\":\"ADD_CONFIRMATIONS\",\"count\":1}").getStatus();
                }));
      }
      start.countDown();
      for (Future<Integer> result : results) {
        assertThat(result.get()).isEqualTo(200);
      }
    }

    assertThat(transaction().get("confirmations")).isEqualTo(12);
    assertThat(order().get("status")).isEqualTo("CONFIRMED");
    assertThat(order().get("version")).isEqualTo(15);
  }

  @Test
  @DisplayName("[9.9] an invalid event gets 409 INVALID_TRANSITION and changes no row")
  void rejectsAnInvalidEvent() throws Exception {
    send(id, "{\"type\":\"ASSIGN_ADDRESS\"}");
    List<Object> before = rows();

    for (String event :
        List.of(
            "{\"type\":\"ASSIGN_ADDRESS\"}",
            "{\"type\":\"ADD_CONFIRMATIONS\",\"count\":1}",
            "{\"type\":\"SETTLE\"}")) {
      MockHttpServletResponse response = send(id, event);

      assertThat(response.getStatus()).isEqualTo(409);
      assertThat(body(response).get("code").asString()).isEqualTo("INVALID_TRANSITION");
      assertThat(body(response).get("trace_id").asString()).matches("[0-9a-f]{32}");
    }
    assertThat(rows()).isEqualTo(before);
  }

  @Test
  @DisplayName("[9.1] an unknown order gets 404 PAYIN_NOT_FOUND")
  void rejectsAnUnknownOrder() throws Exception {
    for (String type :
        List.of("ASSIGN_ADDRESS", "DETECT_PAYMENT", "REPEAT_PAYMENT", "REPEAT_UPDATE")) {
      MockHttpServletResponse response = send(UUID.randomUUID(), "{\"type\":\"" + type + "\"}");

      assertThat(response.getStatus()).isEqualTo(404);
      assertThat(body(response).get("code").asString()).isEqualTo("PAYIN_NOT_FOUND");
    }
  }

  @ParameterizedTest
  @CsvSource(
      delimiter = '|',
      value = {
        "{}                                          | type  | REQUIRED",
        "{\"type\":\"UNKNOWN\"}                      | type  | UNSUPPORTED_VALUE",
        "{\"type\":\"DETECT_PAYMENT\",\"amount\":\"HALF\"} | amount | UNSUPPORTED_VALUE",
        "{\"type\":\"ADD_CONFIRMATIONS\"}            | count | REQUIRED",
        "{\"type\":\"ADD_CONFIRMATIONS\",\"count\":0}   | count | OUT_OF_RANGE",
        "{\"type\":\"ADD_CONFIRMATIONS\",\"count\":\"1\"} | count | INVALID_FORMAT",
      })
  @DisplayName("[9.1] an invalid request gets 400 and changes no row")
  void rejectsAnInvalidRequest(String request, String field, String code) throws Exception {
    List<Object> before = rows();

    MockHttpServletResponse response = send(id, request);

    assertThat(response.getStatus()).isEqualTo(400);
    assertThat(body(response).get("code").asString()).isEqualTo("VALIDATION_ERROR");
    assertThat(body(response).get("field_errors").get(0).get("field").asString()).isEqualTo(field);
    assertThat(body(response).get("field_errors").get(0).get("code").asString()).isEqualTo(code);
    assertThat(rows()).isEqualTo(before);
  }

  @ParameterizedTest(name = "{0}")
  @CsvSource({
    "underpaid, ASSIGN_ADDRESS DETECT_PAYMENT:LOWER ADD_CONFIRMATIONS, ON_HOLD, UNDERPAID, false",
    "overpaid, ASSIGN_ADDRESS DETECT_PAYMENT:HIGHER ADD_CONFIRMATIONS, ON_HOLD, OVERPAID, false",
    "exact, ASSIGN_ADDRESS DETECT_PAYMENT:EXACT ADD_CONFIRMATIONS SETTLE, SETTLED, , false",
    "late, ASSIGN_ADDRESS EXPIRE DETECT_PAYMENT, ON_HOLD, LATE, false",
    "expired, ASSIGN_ADDRESS EXPIRE, EXPIRED, , false",
    "reorg, ASSIGN_ADDRESS DETECT_PAYMENT REORG, AWAITING_PAYMENT, , true",
    "reverted, ASSIGN_ADDRESS DETECT_PAYMENT ADD_CONFIRMATIONS SETTLE REORG, ON_HOLD, REVERTED, false",
    "failed, ASSIGN_ADDRESS DETECT_PAYMENT ADD_CONFIRMATIONS FAIL, FAILED, , false",
  })
  @DisplayName("[F2 10.1] [F2 10.3] the events of each scenario lead to its state and reason")
  void leadsToTheResultOfEachScenario(
      String scenario, String events, String status, String reason, boolean reorg)
      throws Exception {
    for (String event : events.split(" ")) {
      String[] parts = event.split(":");
      String extra =
          parts.length > 1
              ? ",\"amount\":\"" + parts[1] + "\""
              : event.equals("ADD_CONFIRMATIONS") ? ",\"count\":12" : "";
      assertThat(send(id, "{\"type\":\"" + parts[0] + "\"" + extra + "}").getStatus())
          .as(event)
          .isEqualTo(200);
    }

    JsonNode view =
        body(mvc.perform(get("/api/pay/{token}", token)).andReturn().getResponse());
    assertThat(view.get("status").asString()).isEqualTo(status);
    assertThat(view.get("hold_reason").isNull() ? null : view.get("hold_reason").asString())
        .isEqualTo(reason);
    assertThat(view.get("reorg_detected").asBoolean()).isEqualTo(reorg);
  }

  @ParameterizedTest
  @CsvSource({"LOWER, -1", "HIGHER, 1"})
  @DisplayName("[F2 10.1] a wrong amount differs by one minor unit")
  void differsByOneMinorUnit(String amount, int difference) throws Exception {
    send(id, "{\"type\":\"ASSIGN_ADDRESS\"}");
    send(id, "{\"type\":\"DETECT_PAYMENT\",\"amount\":\"" + amount + "\"}");

    assertThat((BigDecimal) transaction().get("amount"))
        .isEqualByComparingTo(new BigDecimal(AMOUNT).add(BigDecimal.valueOf(difference)));
  }

  @Test
  @DisplayName("[F2 10.1] an order of one minor unit cannot receive less: 400 OUT_OF_RANGE")
  void rejectsALowerPaymentOfOneUnit() throws Exception {
    useNewOrder("1");
    send(id, "{\"type\":\"ASSIGN_ADDRESS\"}");
    List<Object> before = rows();

    MockHttpServletResponse response =
        send(id, "{\"type\":\"DETECT_PAYMENT\",\"amount\":\"LOWER\"}");

    assertThat(response.getStatus()).isEqualTo(400);
    JsonNode error = body(response).get("field_errors").get(0);
    assertThat(error.get("field").asString()).isEqualTo("amount");
    assertThat(error.get("code").asString()).isEqualTo("OUT_OF_RANGE");
    assertThat(rows()).isEqualTo(before);
  }

  @Test
  @DisplayName("[F2 4.1] [F2 4.2] REPEAT_PAYMENT changes nothing, except after a reorg")
  void repeatsThePayment() throws Exception {
    send(id, "{\"type\":\"ASSIGN_ADDRESS\"}");
    send(id, "{\"type\":\"DETECT_PAYMENT\"}");
    List<Object> before = rows();
    Object hash = transaction().get("tx_hash");

    apply("{\"type\":\"REPEAT_PAYMENT\"}", "DETECTED", 3, 0);
    assertThat(rows()).isEqualTo(before);

    send(id, "{\"type\":\"REORG\"}");
    apply("{\"type\":\"REPEAT_PAYMENT\"}", "DETECTED", 5, 0);
    assertThat(transaction().get("tx_hash")).isEqualTo(hash);
  }

  @Test
  @DisplayName("[F2 10.2] sends the last view, or the one before, again without changing any row")
  void repeatsTheUpdates() throws Exception {
    try (ChannelClient channel = ChannelClient.open(port, token)) {
      channel.nextPayment();
      send(id, "{\"type\":\"ASSIGN_ADDRESS\"}");
      ChannelClient.Message previous = channel.nextPayment();
      send(id, "{\"type\":\"DETECT_PAYMENT\"}");
      ChannelClient.Message last = channel.nextPayment();
      List<Object> before = rows();

      // Repeating does not count as an update: the views remembered stay the same.
      apply("{\"type\":\"REPEAT_PREVIOUS_UPDATE\"}", "DETECTED", 3, 0);
      assertThat(channel.nextPayment()).isEqualTo(previous);
      apply("{\"type\":\"REPEAT_UPDATE\"}", "DETECTED", 3, 0);
      assertThat(channel.nextPayment()).isEqualTo(last);
      apply("{\"type\":\"REPEAT_PREVIOUS_UPDATE\"}", "DETECTED", 3, 0);
      assertThat(channel.nextPayment()).isEqualTo(previous);

      assertThat(rows()).isEqualTo(before);
    }
  }

  @Test
  @DisplayName("[F2 10.2] a repeat with nothing to repeat gets 409 INVALID_TRANSITION")
  void rejectsARepeatOfNothing() throws Exception {
    for (String type : List.of("REPEAT_PAYMENT", "REPEAT_UPDATE", "REPEAT_PREVIOUS_UPDATE")) {
      assertNothingToRepeat(type);
    }

    // One update: there is a last one, but none before.
    send(id, "{\"type\":\"ASSIGN_ADDRESS\"}");
    assertNothingToRepeat("REPEAT_PREVIOUS_UPDATE");
    assertThat(send(id, "{\"type\":\"REPEAT_UPDATE\"}").getStatus()).isEqualTo(200);
  }

  private void assertNothingToRepeat(String type) throws Exception {
    List<Object> before = rows();

    MockHttpServletResponse response = send(id, "{\"type\":\"" + type + "\"}");

    assertThat(response.getStatus()).as(type).isEqualTo(409);
    assertThat(body(response).get("code").asString()).isEqualTo("INVALID_TRANSITION");
    assertThat(rows()).isEqualTo(before);
  }

  private void apply(String event, String status, int version, int confirmations) throws Exception {
    JsonNode body = body(send(id, event));

    assertThat(body.get("status").asString()).isEqualTo(status);
    assertThat(body.get("version").asInt()).isEqualTo(version);
    assertThat(body.get("confirmations").asInt()).isEqualTo(confirmations);
    assertThat(order().get("status")).isEqualTo(status);
    assertThat(order().get("version")).isEqualTo(version);
  }

  private MockHttpServletResponse send(UUID payinId, String request) throws Exception {
    return mvc.perform(
            post("/api/simulator/payins/{payin_id}/events", payinId)
                .contentType(MediaType.APPLICATION_JSON)
                .content(request))
        .andReturn()
        .getResponse();
  }

  private Map<String, Object> order() {
    return jdbc.sql("SELECT * FROM payins").query().singleRow();
  }

  private Map<String, Object> transaction() {
    return jdbc.sql("SELECT * FROM transactions").query().singleRow();
  }

  private Instant expiresAt() {
    return jdbc.sql("SELECT expires_at FROM payins")
        .query((row, number) -> row.getObject(1, OffsetDateTime.class).toInstant())
        .single();
  }

  private Instant latestChange() {
    return jdbc.sql("SELECT changed_at FROM payin_status_history ORDER BY version DESC LIMIT 1")
        .query((row, number) -> row.getObject(1, OffsetDateTime.class).toInstant())
        .single();
  }

  private List<Object> rows() {
    return List.of(
        jdbc.sql("SELECT * FROM payins").query().listOfRows(),
        jdbc.sql("SELECT * FROM transactions").query().listOfRows(),
        jdbc.sql("SELECT * FROM payin_status_history ORDER BY version").query().listOfRows());
  }

  private JsonNode body(MockHttpServletResponse response) throws IOException {
    return json.readTree(response.getContentAsString());
  }

  @SuppressWarnings("unchecked")
  private static Set<String> contractFields() throws IOException {
    Map<String, Object> contract =
        new Yaml().load(Files.readString(Path.of("..", "contracts", "openapi.yaml")));
    var components = (Map<String, Object>) contract.get("components");
    var schemas = (Map<String, Object>) components.get("schemas");
    var schema = (Map<String, Object>) schemas.get("SimulatorResult");
    return ((Map<String, Object>) schema.get("properties")).keySet();
  }
}
