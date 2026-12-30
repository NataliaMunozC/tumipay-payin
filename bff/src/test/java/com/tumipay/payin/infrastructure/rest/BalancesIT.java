package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.domain.PayinEvent;
import com.tumipay.payin.infrastructure.security.DemoMerchant;
import java.math.BigInteger;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class BalancesIT {

  private static final String MERCHANT = DemoMerchant.INSTANCE.id();

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired CreatePayin createPayin;
  @Autowired ApplyPayinEvent applyPayinEvent;

  private final ObjectMapper json = new ObjectMapper();

  @BeforeEach
  void emptyTables() {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
  }

  private UUID settled(String merchant, String asset, String network, String amount) {
    String order = UUID.randomUUID().toString();
    var payer = new CreatePayinCommand.Payer("CC", "1000000", "Payer Demo", "payer@example.com");
    UUID id =
        createPayin
            .create(
                merchant,
                order,
                new CreatePayinCommand(
                    order, amount, asset, network, "CO", payer, null, null, null, null))
            .payinId();
    applyPayinEvent.apply(id, new PayinEvent.AddressAssigned("0xdeposit"));
    applyPayinEvent.apply(
        id, new PayinEvent.PaymentDetected("0x" + order, 100, "0xpayer", new BigInteger(amount)));
    applyPayinEvent.apply(id, new PayinEvent.ConfirmationsAdded(12));
    applyPayinEvent.apply(id, new PayinEvent.Settled());
    return id;
  }

  private JsonNode balances() throws Exception {
    MockHttpServletResponse response =
        mvc.perform(
                get("/api/balances")
                    .with(
                        authentication(
                            UsernamePasswordAuthenticationToken.authenticated(
                                DemoMerchant.INSTANCE, null, List.of()))))
            .andReturn()
            .getResponse();
    assertThat(response.getStatus()).isEqualTo(200);
    return json.readTree(response.getContentAsString());
  }

  private JsonNode expected(String usdc, String usdt) {
    return json.readTree(
        """
        [{"asset": "USDC", "amount": "%s", "decimals": 6},
         {"asset": "USDT", "amount": "%s", "decimals": 6}]
        """
            .formatted(usdc, usdt));
  }

  @Test
  @DisplayName("[F3 1.5] [F3 1.6] adds the networks of an asset; an asset without entries has zero")
  void addsTheNetworksOfAnAsset() throws Exception {
    settled(MERCHANT, "USDC", "POLYGON", "1000000");
    settled(MERCHANT, "USDC", "ETHEREUM", "250000");

    assertThat(balances().get("balances")).isEqualTo(expected("1250000", "0"));
  }

  @Test
  @DisplayName("[F3 1.5] subtracts the reversals")
  void subtractsTheReversals() throws Exception {
    settled(MERCHANT, "USDT", "POLYGON", "1000000");
    UUID reverted = settled(MERCHANT, "USDT", "POLYGON", "70");

    applyPayinEvent.apply(reverted, new PayinEvent.Reorged());

    assertThat(balances().get("balances")).isEqualTo(expected("0", "1000000"));
  }

  @Test
  @DisplayName("[F3 1.8] a balance above 2^53 arrives as exact text")
  void sendsTheExactAmountAsText() throws Exception {
    settled(MERCHANT, "USDC", "POLYGON", "100000000000000000000000001");
    settled(MERCHANT, "USDC", "POLYGON", "1");

    assertThat(balances().get("balances"))
        .isEqualTo(expected("100000000000000000000000002", "0"));
  }

  @Test
  @DisplayName("[F3 7.2] the entries of another merchant do not count")
  void ignoresOtherMerchants() throws Exception {
    settled("another-merchant", "USDC", "POLYGON", "1000000");

    assertThat(balances().get("balances")).isEqualTo(expected("0", "0"));
  }

  @Test
  @DisplayName("[F3 8.6] tells the time of the server")
  void tellsTheTimeOfTheServer() throws Exception {
    JsonNode body = balances();

    assertThat(body.propertyNames()).containsExactlyInAnyOrder("balances", "server_time");
    assertThat(Instant.parse(body.get("server_time").asString()))
        .isBetween(Instant.now().minusSeconds(60), Instant.now().plusSeconds(1));
  }

  @Test
  @DisplayName("[F3 7.1] without a session, 401")
  void needsASession() throws Exception {
    MockHttpServletResponse response =
        mvc.perform(get("/api/balances")).andReturn().getResponse();

    assertThat(response.getStatus()).isEqualTo(401);
    assertThat(json.readTree(response.getContentAsString()).get("code").asString())
        .isEqualTo("UNAUTHENTICATED");
  }
}
