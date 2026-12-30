package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.application.CreateResult;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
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
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.yaml.snakeyaml.Yaml;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PaymentViewIT {

  /** More than {@code Long.MAX_VALUE}. */
  private static final String AMOUNT = "100000000000000000000000001";

  private static final String TX_HASH = "0x" + "ab".repeat(32);

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired CreatePayin createPayin;

  private final ObjectMapper json = new ObjectMapper();

  @BeforeEach
  void emptyTables() {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
  }

  @Test
  @DisplayName("[6.2] returns the view without a session")
  void returnsTheViewWithoutASession() throws Exception {
    CreateResult order = createOrder("POLYGON");

    MockHttpServletResponse response = view(order.linkToken());

    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(response.getCookie("JSESSIONID")).isNull();
    JsonNode body = body(response);
    assertThat(body.get("reference").asString()).startsWith("PAY-");
    assertThat(body.get("status").asString()).isEqualTo("CREATED");
    assertThat(body.get("version").asInt()).isEqualTo(1);
    assertThat(body.get("asset").asString()).isEqualTo("USDC");
    assertThat(body.get("network").asString()).isEqualTo("POLYGON");
    assertThat(body.get("decimals").asInt()).isEqualTo(6);
    assertThat(body.get("confirmations").asInt()).isZero();
    assertThat(body.get("required_confirmations").asInt()).isEqualTo(5);
    assertThat(body.get("deposit_address").isNull()).isTrue();
    assertThat(body.get("tx_hash").isNull()).isTrue();
    assertThat(body.get("explorer_url").isNull()).isTrue();
    assertThat(body.get("expires_at").isNull()).isTrue();
    assertThat(Instant.parse(body.get("server_time").asString()))
        .isBetween(Instant.now().minusSeconds(60), Instant.now().plusSeconds(1));
  }

  @Test
  @DisplayName("[3.4] the amount is a JSON string of minor units")
  void sendsTheAmountAsAString() throws Exception {
    JsonNode amount = body(view(createOrder("POLYGON").linkToken())).get("amount");

    assertThat(amount.isString()).isTrue();
    assertThat(amount.asString()).isEqualTo(AMOUNT);
  }

  @Test
  @DisplayName("[6.3] an unknown token gets 404 PAYIN_NOT_FOUND")
  void rejectsAnUnknownToken() throws Exception {
    createOrder("POLYGON");

    MockHttpServletResponse response = view("unknown-token");

    assertThat(response.getStatus()).isEqualTo(404);
    assertThat(body(response).get("code").asString()).isEqualTo("PAYIN_NOT_FOUND");
    assertThat(body(response).get("trace_id").asString()).matches("[0-9a-f]{32}");
    assertThat(response.getContentAsString()).doesNotContain("unknown-token");
  }

  @Test
  @DisplayName("[6.4] the response has exactly the PaymentView fields of openapi.yaml")
  void hasExactlyTheFieldsOfTheContract() throws Exception {
    CreateResult order = createOrder("POLYGON");
    assertThat(body(view(order.linkToken())).propertyNames())
        .containsExactlyInAnyOrderElementsOf(contractFields());

    detectTransaction(order);

    JsonNode detected = body(view(order.linkToken()));
    assertThat(detected.propertyNames())
        .containsExactlyInAnyOrderElementsOf(contractFields());
    assertThat(detected.get("status").asString()).isEqualTo("DETECTED");
    assertThat(detected.get("confirmations").asInt()).isEqualTo(3);
    assertThat(detected.get("tx_hash").asString()).isEqualTo(TX_HASH);
    assertThat(detected.get("deposit_address").asString()).isEqualTo("0xdeposit");
    assertThat(Instant.parse(detected.get("expires_at").asString()))
        .isEqualTo(Instant.parse("2027-01-01T00:00:00Z"));
  }

  @Test
  @DisplayName("[6.4] payer data, payin_id and client_order_id values are absent from the body")
  void hidesPrivateData() throws Exception {
    CreateResult order = createOrder("POLYGON");
    detectTransaction(order);

    MockHttpServletResponse response = view(order.linkToken());

    assertThat(response.getStatus()).isEqualTo(200);
    assertThat(response.getContentAsString())
        .doesNotContain(
            order.payinId().toString(),
            "private-order-id",
            "900123456",
            "Payer Private",
            "private@example.com",
            "Private description",
            "private-webhook",
            order.linkToken());
  }

  @Test
  @DisplayName("[6.6] the 200 and 404 responses have Referrer-Policy: no-referrer")
  void sendsNoReferrer() throws Exception {
    CreateResult order = createOrder("POLYGON");

    assertThat(view(order.linkToken()).getHeader("Referrer-Policy")).isEqualTo("no-referrer");
    assertThat(view("unknown-token").getHeader("Referrer-Policy")).isEqualTo("no-referrer");
  }

  @ParameterizedTest
  @CsvSource({"ETHEREUM, https://sepolia.etherscan.io", "POLYGON, https://amoy.polygonscan.com"})
  @DisplayName("[7.9] [F2 8.2] explorer_url points to the test explorer of the order's network")
  void linksToTheExplorerOfTheNetwork(String network, String explorer) throws Exception {
    CreateResult order = createOrder(network);
    detectTransaction(order);

    assertThat(body(view(order.linkToken())).get("explorer_url").asString())
        .isEqualTo(explorer + "/tx/" + TX_HASH);
  }

  private CreateResult createOrder(String network) {
    return createPayin.create(
        "demo-merchant",
        "key-1",
        new CreatePayinCommand(
            "private-order-id",
            AMOUNT,
            "USDC",
            network,
            "CO",
            new CreatePayinCommand.Payer("CC", "900123456", "Payer Private", "private@example.com"),
            "Private description",
            30,
            "https://example.com/private-webhook",
            null));
  }

  /** The simulator does not exist yet, so the state is written directly. */
  private void detectTransaction(CreateResult order) {
    jdbc.sql(
            "UPDATE payins SET status = 'DETECTED', version = 3, deposit_address = '0xdeposit',"
                + " expires_at = '2027-01-01T00:00:00Z', current_tx_hash = :hash WHERE id = :id")
        .param("hash", TX_HASH)
        .param("id", order.payinId())
        .update();
    jdbc.sql(
            "INSERT INTO transactions (payin_id, tx_hash, block_number, from_address, amount,"
                + " confirmations) VALUES (:id, :hash, 1, '0xfrom', 1, 3)")
        .param("id", order.payinId())
        .param("hash", TX_HASH)
        .update();
  }

  private MockHttpServletResponse view(String token) throws Exception {
    return mvc.perform(get("/api/pay/{token}", token)).andReturn().getResponse();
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
    var schema = (Map<String, Object>) schemas.get("PaymentView");
    return ((Map<String, Object>) schema.get("properties")).keySet();
  }
}
