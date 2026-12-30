package com.tumipay.payin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.params.provider.Arguments.arguments;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinStatus;
import java.math.BigInteger;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class CreatePayinIT {

  private static final String MERCHANT = "merchant-1";

  @Autowired CreatePayin createPayin;
  @Autowired PayinRepository payins;
  @Autowired JdbcClient jdbc;

  @BeforeEach
  void emptyTables() {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
  }

  private static CreatePayinCommand order(String clientOrderId, String amount) {
    return new CreatePayinCommand(
        clientOrderId,
        amount,
        "USDC",
        "POLYGON",
        "CO",
        new CreatePayinCommand.Payer("CC", "1000000", "Payer Demo", "payer@example.com"),
        null,
        null,
        null,
        null);
  }

  private static CreatePayinCommand order() {
    return order("order-1", "125500000");
  }

  private long count(String table) {
    return jdbc.sql("SELECT count(*) FROM " + table).query(Long.class).single();
  }

  @Test
  @DisplayName("[5.1] stores the order as CREATED with version 1 and its history entry")
  void storesTheOrder() {
    Instant before = Instant.now().truncatedTo(ChronoUnit.MICROS);
    CreateResult result = createPayin.create(MERCHANT, "key-1", order());
    Instant after = Instant.now();

    assertThat(result.repeated()).isFalse();
    assertThat(result.status()).isEqualTo(PayinStatus.CREATED);
    var row =
        jdbc.sql("SELECT * FROM payins WHERE id = ?").param(result.payinId()).query().singleRow();
    assertThat(row)
        .containsEntry("merchant_id", MERCHANT)
        .containsEntry("client_order_id", "order-1")
        .containsEntry("status", "CREATED")
        .containsEntry("version", 1)
        .containsEntry("link_token", result.linkToken())
        .containsEntry("expiration_minutes", 30)
        .containsEntry("payer_email", "payer@example.com");
    assertThat(row.get("amount").toString()).isEqualTo("125500000");
    assertThat(row.get("reference").toString()).matches("PAY-[0-9A-Z]{10}");
    assertThat(row.get("created_at")).isNotNull();
    assertThat(
            jdbc.sql("SELECT status, version FROM payin_status_history WHERE payin_id = ?")
                .param(result.payinId())
                .query()
                .singleRow())
        .containsEntry("status", "CREATED")
        .containsEntry("version", 1);
    Instant createdAt = instant("SELECT created_at FROM payins WHERE id = ?", result.payinId());
    assertThat(createdAt).isBetween(before, after);
    assertThat(
            instant(
                "SELECT changed_at FROM payin_status_history WHERE payin_id = ?", result.payinId()))
        .isEqualTo(createdAt);
  }

  private Instant instant(String sql, UUID id) {
    return jdbc.sql(sql)
        .param(id)
        .query((row, number) -> row.getObject(1, OffsetDateTime.class).toInstant())
        .single();
  }

  @Test
  @DisplayName("[5.5] same key and data returns the original order and token")
  void sameKeyAndDataReturnsTheOriginal() {
    CreateResult first = createPayin.create(MERCHANT, "key-1", order());

    CreateResult second = createPayin.create(MERCHANT, "key-1", order());

    assertThat(second.repeated()).isTrue();
    assertThat(second.payinId()).isEqualTo(first.payinId());
    assertThat(second.linkToken()).isEqualTo(first.linkToken());
    assertThat(count("payins")).isEqualTo(1);
    assertThat(count("payin_status_history")).isEqualTo(1);
  }

  static Stream<Arguments> otherData() {
    var payer = new CreatePayinCommand.Payer("CC", "1000000", "Payer Demo", "payer@example.com");
    return Stream.of(
        arguments("client_order_id", order("order-2", "125500000")),
        arguments("amount", order("order-1", "125500001")),
        arguments("asset", order("USDT", "POLYGON", "CO", payer, null, null, null, null)),
        arguments("network", order("USDC", "ETHEREUM", "CO", payer, null, null, null, null)),
        arguments("country_code", order("USDC", "POLYGON", "MX", payer, null, null, null, null)),
        arguments("document_type", withPayer("CE", "1000000", "Payer Demo", "payer@example.com")),
        arguments("document_number", withPayer("CC", "1000001", "Payer Demo", "payer@example.com")),
        arguments("name", withPayer("CC", "1000000", "Other Demo", "payer@example.com")),
        arguments("email", withPayer("CC", "1000000", "Payer Demo", "other@example.com")),
        arguments("description", order("USDC", "POLYGON", "CO", payer, "Other", null, null, null)),
        arguments("expiration_minutes", order("USDC", "POLYGON", "CO", payer, null, 31, null, null)),
        arguments(
            "webhook_url",
            order("USDC", "POLYGON", "CO", payer, null, null, "https://example.com/hook", null)),
        arguments(
            "source_wallet_address",
            order("USDC", "POLYGON", "CO", payer, null, null, null, "0x" + "a".repeat(40))));
  }

  private static CreatePayinCommand withPayer(
      String documentType, String documentNumber, String name, String email) {
    var payer = new CreatePayinCommand.Payer(documentType, documentNumber, name, email);
    return order("USDC", "POLYGON", "CO", payer, null, null, null, null);
  }

  private static CreatePayinCommand order(
      String asset,
      String network,
      String country,
      CreatePayinCommand.Payer payer,
      String description,
      Integer expirationMinutes,
      String webhookUrl,
      String wallet) {
    return new CreatePayinCommand(
        "order-1",
        "125500000",
        asset,
        network,
        country,
        payer,
        description,
        expirationMinutes,
        webhookUrl,
        wallet);
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("otherData")
  @DisplayName("[5.6] same key with different data is rejected")
  void sameKeyWithDifferentDataIsRejected(String field, CreatePayinCommand changed) {
    createPayin.create(MERCHANT, "key-1", order());

    assertThatThrownBy(() -> createPayin.create(MERCHANT, "key-1", changed))
        .isInstanceOf(IdempotencyKeyReusedException.class);
    assertThat(count("payins")).isEqualTo(1);
  }

  @RepeatedTest(20)
  @DisplayName("[5.7] simultaneous requests with one key create one order")
  void simultaneousRequestsCreateOneOrder() throws Exception {
    int requests = 8;
    var ready = new CountDownLatch(requests);
    var start = new CountDownLatch(1);
    var results = new ArrayList<CreateResult>();

    try (var executor = Executors.newFixedThreadPool(requests)) {
      List<Future<CreateResult>> futures = new ArrayList<>();
      for (int i = 0; i < requests; i++) {
        futures.add(
            executor.submit(
                () -> {
                  ready.countDown();
                  start.await();
                  return createPayin.create(MERCHANT, "key-1", order());
                }));
      }
      ready.await();
      start.countDown();
      for (Future<CreateResult> future : futures) {
        results.add(future.get());
      }
    }

    assertThat(count("payins")).isEqualTo(1);
    assertThat(results).extracting(CreateResult::payinId).containsOnly(results.getFirst().payinId());
    assertThat(results).filteredOn(result -> !result.repeated()).hasSize(1);
  }

  @Test
  @DisplayName("[5.8] repeated client_order_id under another key is rejected and frees that key")
  void repeatedClientOrderIdFreesTheKey() {
    createPayin.create(MERCHANT, "key-1", order());

    assertThatThrownBy(() -> createPayin.create(MERCHANT, "key-2", order()))
        .isInstanceOf(DuplicateClientOrderIdException.class);

    assertThat(count("payins")).isEqualTo(1);
    assertThat(count("idempotency_keys")).isEqualTo(1);
    CreateResult retry = createPayin.create(MERCHANT, "key-2", order("order-2", "125500000"));
    assertThat(retry.repeated()).isFalse();
  }

  @Test
  @DisplayName("[6.1] tokens have 32 random bytes and differ from every other identifier")
  void tokensAreRandomAndIndependent() {
    CreateResult first = createPayin.create(MERCHANT, "key-1", order());
    CreateResult second = createPayin.create(MERCHANT, "key-2", order("order-2", "125500000"));

    assertThat(Base64.getUrlDecoder().decode(first.linkToken())).hasSize(32);
    assertThat(first.linkToken())
        .matches("[A-Za-z0-9_-]{43}")
        .isNotEqualTo(second.linkToken())
        .isNotEqualTo(first.payinId().toString())
        .isNotEqualTo(
            jdbc.sql("SELECT reference FROM payins WHERE id = ?")
                .param(first.payinId())
                .query(String.class)
                .single());
  }

  @Test
  @DisplayName("[5.5] a stored order is loaded back with its transfer")
  void loadsTheStoredOrderWithItsTransfer() {
    UUID id = createPayin.create(MERCHANT, "key-1", order()).payinId();
    jdbc.sql("INSERT INTO transactions VALUES (?, '0xhash', 100, '0xpayer', 125500000, 3)")
        .param(id)
        .update();
    jdbc.sql("UPDATE payins SET current_tx_hash = '0xhash' WHERE id = ?").param(id).update();

    Payin payin = payins.findForUpdate(id).orElseThrow();

    assertThat(payin.amount().value()).isEqualTo(new BigInteger("125500000"));
    assertThat(payin.asset()).isEqualTo("USDC");
    assertThat(payin.network()).isEqualTo("POLYGON");
    assertThat(payin.requiredConfirmations()).isEqualTo(5);
    assertThat(payin.transaction().confirmations()).isEqualTo(3);
    assertThat(payins.findForUpdate(UUID.randomUUID())).isEmpty();
  }
}
