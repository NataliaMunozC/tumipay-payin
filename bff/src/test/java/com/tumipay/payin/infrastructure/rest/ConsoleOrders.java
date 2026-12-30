package com.tumipay.payin.infrastructure.rest;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.tumipay.payin.infrastructure.security.DemoMerchant;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Stores orders with an exact date and state, and reads the console as the demo merchant. */
class ConsoleOrders {

  static final String MERCHANT = DemoMerchant.INSTANCE.id();
  static final Instant NOON = Instant.parse("2026-12-30T12:00:00Z");

  record Reply(int status, JsonNode body) {

    List<String> ids() {
      return body.get("items").valueStream().map(item -> item.get("payin_id").asString()).toList();
    }

    List<String> fieldErrors() {
      return body.get("field_errors").valueStream().map(e -> e.get("field").asString()).toList();
    }
  }

  private final JdbcClient jdbc;
  private final MockMvc mvc;
  private final ObjectMapper json = new ObjectMapper();

  ConsoleOrders(JdbcClient jdbc, MockMvc mvc) {
    this.jdbc = jdbc;
    this.mvc = mvc;
  }

  void clear() {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
  }

  UUID add(String clientOrderId, Instant createdAt) {
    return add(MERCHANT, clientOrderId, "AWAITING_PAYMENT", "USDC", "POLYGON", createdAt);
  }

  UUID add(
      String merchant, String order, String status, String asset, String network, Instant date) {
    return jdbc.sql(
            """
            INSERT INTO payins (
              merchant_id, client_order_id, reference, link_token, status, version, amount, asset,
              network, country_code, payer_document_type, payer_document_number, payer_name,
              payer_email, description, expiration_minutes, created_at)
            VALUES (
              :merchant, :order, 'PAY-' || :order, 'token-' || :merchant || :order, :status, 1,
              1250500000, :asset, :network, 'CO', 'CC', '99887766', 'Zulema Privada',
              'zulema@example.com', 'Nota privada', 30, :date)
            RETURNING id
            """)
        .param("merchant", merchant)
        .param("order", order)
        .param("status", status)
        .param("asset", asset)
        .param("network", network)
        .param("date", date.atOffset(ZoneOffset.UTC))
        .query(UUID.class)
        .single();
  }

  /** The last one added is the current one. */
  void addTransaction(UUID id, String hash, int confirmations, boolean reverted) {
    jdbc.sql(
            """
            INSERT INTO transactions (
              payin_id, tx_hash, block_number, from_address, amount, confirmations, reverted)
            VALUES (?, ?, 100, '0xpayer', 1250500000, ?, ?)
            """)
        .params(id, hash, confirmations, reverted)
        .update();
    jdbc.sql("UPDATE payins SET current_tx_hash = ? WHERE id = ?").params(hash, id).update();
  }

  void setStatus(UUID id, String status) {
    jdbc.sql("UPDATE payins SET status = ? WHERE id = ?").params(status, id).update();
  }

  /** {@code GET /api/payins} with the given pairs of name and value. */
  Reply list(String... query) throws Exception {
    MockHttpServletRequestBuilder request = get("/api/payins");
    for (int i = 0; i < query.length; i += 2) {
      request.queryParam(query[i], query[i + 1]);
    }
    return send(request);
  }

  Reply send(MockHttpServletRequestBuilder request) throws Exception {
    MockHttpServletResponse response =
        mvc.perform(
                request.with(
                    authentication(
                        UsernamePasswordAuthenticationToken.authenticated(
                            DemoMerchant.INSTANCE, null, List.of()))))
            .andReturn()
            .getResponse();
    return new Reply(response.getStatus(), json.readTree(response.getContentAsString()));
  }

}
