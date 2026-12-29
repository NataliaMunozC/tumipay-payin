package com.tumipay.payin.infrastructure.simulator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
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

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
@Import(TestcontainersConfiguration.class)
class SimulatorIT {

  /** More than {@code Long.MAX_VALUE}. */
  private static final String AMOUNT = "100000000000000000000000001";

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired CreatePayin createPayin;

  private final ObjectMapper json = new ObjectMapper();
  private UUID id;

  @BeforeEach
  void createOrder() {
    jdbc.sql("TRUNCATE idempotency_keys, transactions, payin_status_history, payins").update();
    id =
        createPayin
            .create(
                "demo-merchant",
                "key-1",
                new CreatePayinCommand(
                    "order-1",
                    AMOUNT,
                    "USDC",
                    "ETHEREUM",
                    "CO",
                    new CreatePayinCommand.Payer("CC", "1", "Payer", "payer@example.com"),
                    null,
                    30,
                    null,
                    null))
            .payinId();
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
    for (String type : List.of("ASSIGN_ADDRESS", "DETECT_PAYMENT")) {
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
        "{\"type\":\"REORG\"}                        | type  | UNSUPPORTED_VALUE",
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
