package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.infrastructure.security.DemoMerchant;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.yaml.snakeyaml.Yaml;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PayinApiIT {

  private static final String VALID_ORDER =
      """
      {
        "client_order_id": "order-1",
        "amount": "125500000",
        "asset": "USDC",
        "network": "POLYGON",
        "country_code": "CO",
        "payer": {
          "document_type": "CC",
          "document_number": "1000000",
          "name": "Payer Demo",
          "email": "payer@example.com"
        },
        "expiration_minutes": 30
      }
      """;

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;

  private final ObjectMapper json = new ObjectMapper();

  private record Reply(int status, JsonNode body) {}

  @BeforeEach
  void emptyTables() {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
  }

  @Test
  @DisplayName("[2.2] returns decimals and required confirmations per asset and network")
  void returnsTheCatalog() throws Exception {
    Reply reply = send(get("/api/assets").with(merchant()));

    assertThat(reply.status()).isEqualTo(200);
    assertThat(reply.body())
        .isEqualTo(
            json.readTree(
                """
                {"assets": [
                  {"asset": "USDC", "networks": [
                    {"network": "ETHEREUM", "decimals": 6, "required_confirmations": 12},
                    {"network": "POLYGON", "decimals": 6, "required_confirmations": 5}]},
                  {"asset": "USDT", "networks": [
                    {"network": "ETHEREUM", "decimals": 6, "required_confirmations": 12},
                    {"network": "POLYGON", "decimals": 6, "required_confirmations": 5}]}
                ]}
                """));
  }

  @Test
  @DisplayName("[5.1] [5.13] returns 201 with payin_id, payment_url and status")
  void createsAnOrder() throws Exception {
    Reply reply = create("key-1", VALID_ORDER);

    assertThat(reply.status()).isEqualTo(201);
    var row = jdbc.sql("SELECT id, link_token, merchant_id FROM payins").query().singleRow();
    assertThat(row).containsEntry("merchant_id", DemoMerchant.INSTANCE.id());
    assertThat(reply.body().get("payin_id").asString()).isEqualTo(row.get("id").toString());
    assertThat(reply.body().get("payment_url").asString())
        .isEqualTo("http://localhost:4200/pay/" + row.get("link_token"));
    assertThat(reply.body().get("status").asString()).isEqualTo("CREATED");
  }

  @Test
  @DisplayName("[5.2] [5.3] returns 400 with one field_errors entry per invalid field")
  void reportsEveryInvalidField() throws Exception {
    Reply reply =
        create(
            "key-1",
            """
            {"client_order_id": "order 1", "amount": "0", "asset": "USDC", "network": "POLYGON",
             "country_code": "CO", "expiration_minutes": 4,
             "payer": {"document_type": "CC", "document_number": "1", "name": "Payer Demo",
                       "email": "not-an-email"}}
            """);

    assertError(reply, 400, "VALIDATION_ERROR");
    assertThat(reply.body().get("field_errors").valueStream().toList())
        .extracting(error -> error.get("field").asString() + ":" + error.get("code").asString())
        .containsExactlyInAnyOrder(
            "client_order_id:INVALID_FORMAT",
            "amount:NOT_POSITIVE",
            "expiration_minutes:OUT_OF_RANGE",
            "payer.email:INVALID_FORMAT");
    assertThat(orders()).isZero();
  }

  @ParameterizedTest
  @ValueSource(strings = {"125500000", "125.5", "true"})
  @DisplayName("[3.4] rejects an amount sent as a JSON number with 400 VALIDATION_ERROR")
  void rejectsAnAmountThatIsNotAString(String amount) throws Exception {
    Reply reply = create("key-1", VALID_ORDER.replace("\"125500000\"", amount));

    assertError(reply, 400, "VALIDATION_ERROR");
    assertThat(orders()).isZero();
  }

  @ParameterizedTest
  @ValueSource(strings = {"30.5", "\"30\"", "\"\"", "true"})
  @DisplayName("[4.5] rejects an expiration that is not a whole JSON number")
  void rejectsAnExpirationThatIsNotAWholeNumber(String expiration) throws Exception {
    Reply reply =
        create(
            "key-1",
            VALID_ORDER.replace(
                "\"expiration_minutes\": 30", "\"expiration_minutes\": " + expiration));

    assertError(reply, 400, "VALIDATION_ERROR");
    assertThat(orders()).isZero();
  }

  @ParameterizedTest
  @CsvSource(
      delimiter = ';',
      textBlock =
          """
          "125500000" ; 125500000 ; amount
          "expiration_minutes": 30 ; "expiration_minutes": 30.5 ; expiration_minutes
          "payer@example.com" ; 7 ; payer.email
          """,
      quoteCharacter = '\'')
  @DisplayName("[5.3] a value of the wrong JSON type names its field")
  void namesTheFieldOfAWrongType(String valid, String invalid, String field) throws Exception {
    Reply reply = create("key-1", VALID_ORDER.replace(valid, invalid));

    assertError(reply, 400, "VALIDATION_ERROR");
    assertThat(reply.body().get("field_errors"))
        .isEqualTo(
            json.readTree("[{\"field\": \"%s\", \"code\": \"INVALID_FORMAT\"}]".formatted(field)));
  }

  @ParameterizedTest
  @ValueSource(strings = {"{\"client_order_id\": ", "null", ""})
  @DisplayName("[5.3] malformed JSON gets 400 VALIDATION_ERROR, not 500")
  void rejectsAnUnreadableBody(String body) throws Exception {
    assertError(create("key-1", body), 400, "VALIDATION_ERROR");
  }

  @ParameterizedTest
  @MethodSource("missingKeys")
  @DisplayName("[5.4] returns 400 VALIDATION_ERROR without an Idempotency-Key")
  void rejectsARequestWithoutAKey(String key) throws Exception {
    assertError(create(key, VALID_ORDER), 400, "VALIDATION_ERROR");
    assertThat(orders()).isZero();
  }

  static Stream<Arguments> missingKeys() {
    return Stream.of(Arguments.of((String) null), Arguments.of(""), Arguments.of("  "));
  }

  @Test
  @DisplayName("[5.4] accepts an Idempotency-Key of 255 characters")
  void acceptsTheLongestKey() throws Exception {
    assertThat(create("k".repeat(255), VALID_ORDER).status()).isEqualTo(201);
  }

  @ParameterizedTest
  @ValueSource(ints = {256, 6000})
  @DisplayName("[5.4] rejects a longer Idempotency-Key with 400 VALIDATION_ERROR")
  void rejectsAKeyThatIsTooLong(int length) throws Exception {
    // Random, because PostgreSQL compresses a repetitive key and could still index it.
    byte[] bytes = new byte[length];
    new SecureRandom().nextBytes(bytes);
    String key = Base64.getEncoder().encodeToString(bytes).substring(0, length);

    assertError(create(key, VALID_ORDER), 400, "VALIDATION_ERROR");
    assertThat(orders()).isZero();
  }

  @Test
  @DisplayName("[5.5] returns 200 with the same payin_id and payment_url")
  void returnsTheOriginalOrder() throws Exception {
    Reply first = create("key-1", VALID_ORDER);
    Reply second = create("key-1", VALID_ORDER);

    assertThat(second.status()).isEqualTo(200);
    assertThat(second.body()).isEqualTo(first.body());
    assertThat(orders()).isOne();
  }

  @Test
  @DisplayName("[5.6] returns 409 IDEMPOTENCY_KEY_REUSED")
  void rejectsAKeyUsedWithOtherData() throws Exception {
    create("key-1", VALID_ORDER);

    Reply reply = create("key-1", VALID_ORDER.replace("125500000", "1"));

    assertError(reply, 409, "IDEMPOTENCY_KEY_REUSED");
  }

  @Test
  @DisplayName("[5.8] returns 409 DUPLICATE_CLIENT_ORDER_ID")
  void rejectsARepeatedClientOrderId() throws Exception {
    create("key-1", VALID_ORDER);

    Reply reply = create("key-2", VALID_ORDER);

    assertError(reply, 409, "DUPLICATE_CLIENT_ORDER_ID");
    assertThat(orders()).isOne();
  }

  @Test
  @DisplayName("response fields match openapi.yaml")
  void responsesMatchTheContract() throws Exception {
    JsonNode catalog = send(get("/api/assets").with(merchant())).body();
    assertMatchesSchema(catalog, "AssetCatalog");
    assertMatchesSchema(catalog.get("assets").get(0), "Asset");
    assertMatchesSchema(catalog.get("assets").get(0).get("networks").get(0), "AssetNetwork");
    assertMatchesSchema(create("key-1", VALID_ORDER).body(), "CreatePayinResponse");

    JsonNode invalid = create("key-2", "{}").body();
    assertMatchesSchema(invalid, "Error");
    assertMatchesSchema(invalid.get("field_errors").get(0), "FieldError");
    // An error without invalid fields omits the list instead of sending null.
    assertThat(create("key-2", "not json").body().propertyNames())
        .containsExactlyInAnyOrder("code", "trace_id");
  }

  private Reply create(String idempotencyKey, String body) throws Exception {
    MockHttpServletRequestBuilder request =
        post("/api/payins")
            .with(merchant())
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body);
    if (idempotencyKey != null) {
      request.header("Idempotency-Key", idempotencyKey);
    }
    return send(request);
  }

  private Reply send(MockHttpServletRequestBuilder request) throws Exception {
    var response = mvc.perform(request).andReturn().getResponse();
    return new Reply(response.getStatus(), json.readTree(response.getContentAsString()));
  }

  private static RequestPostProcessor merchant() {
    return authentication(
        UsernamePasswordAuthenticationToken.authenticated(DemoMerchant.INSTANCE, null, List.of()));
  }

  private long orders() {
    return jdbc.sql("SELECT count(*) FROM payins").query(Long.class).single();
  }

  private static void assertError(Reply reply, int status, String code) {
    assertThat(reply.status()).isEqualTo(status);
    assertThat(reply.body().get("code").asString()).isEqualTo(code);
    assertThat(reply.body().get("trace_id").asString()).matches("[0-9a-f]{32}");
  }

  /** Every field is declared in the schema, and every required one is present. */
  @SuppressWarnings("unchecked")
  private static void assertMatchesSchema(JsonNode body, String name) throws IOException {
    Map<String, Object> contract =
        new Yaml().load(Files.readString(Path.of("..", "contracts", "openapi.yaml")));
    var components = (Map<String, Object>) contract.get("components");
    var schemas = (Map<String, Object>) components.get("schemas");
    var schema = (Map<String, Object>) schemas.get(name);
    Set<String> declared = ((Map<String, Object>) schema.get("properties")).keySet();

    assertThat(body.propertyNames())
        .isSubsetOf(declared)
        .containsAll((List<String>) schema.get("required"));
  }
}
