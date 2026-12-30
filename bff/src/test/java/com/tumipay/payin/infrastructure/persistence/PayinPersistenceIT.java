package com.tumipay.payin.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.application.ExpirePayins;
import com.tumipay.payin.application.PayinRepository;
import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinEvent;
import com.tumipay.payin.domain.PayinStatus;
import java.math.BigInteger;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class PayinPersistenceIT {

  private static final BigInteger AMOUNT = new BigInteger("125500000");
  private static final PayinEvent REORG = new PayinEvent.Reorged();

  @Autowired CreatePayin createPayin;
  @Autowired ApplyPayinEvent applyPayinEvent;
  @Autowired ExpirePayins expirePayins;
  @Autowired PayinRepository payins;
  @Autowired JdbcClient jdbc;

  @BeforeEach
  void emptyTables() {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
  }

  private UUID awaitingPayment(String clientOrderId) {
    var payer = new CreatePayinCommand.Payer("CC", "1000000", "Payer Demo", "payer@example.com");
    UUID id =
        createPayin
            .create(
                "merchant-1",
                "key-" + clientOrderId,
                new CreatePayinCommand(
                    clientOrderId, AMOUNT.toString(), "USDC", "POLYGON", "CO", payer, null, null,
                    null, null))
            .payinId();
    applyPayinEvent.apply(id, new PayinEvent.AddressAssigned("0xdeposit"));
    return id;
  }

  private static PayinEvent transfer(String hash, long block, BigInteger amount) {
    return new PayinEvent.PaymentDetected(hash, block, "0xpayer", amount);
  }

  private static PayinEvent confirmations(int count) {
    return new PayinEvent.ConfirmationsAdded(count);
  }

  private Payin load(UUID id) {
    return payins.findForUpdate(id).orElseThrow();
  }

  private List<Map<String, Object>> rows(String table) {
    return jdbc.sql("SELECT * FROM " + table + " ORDER BY 1, 2").query().listOfRows();
  }

  private void setOverdue(UUID id) {
    jdbc.sql("UPDATE payins SET expires_at = now() - interval '1 second' WHERE id = ?")
        .param(id)
        .update();
  }

  @Test
  @DisplayName("the hold reason is read back as stored")
  void storesTheHoldReason() {
    UUID id = awaitingPayment("order-1");
    applyPayinEvent.apply(id, transfer("0xhash", 100, AMOUNT.subtract(BigInteger.ONE)));

    Payin held = applyPayinEvent.apply(id, confirmations(5));

    assertThat(held.holdReason()).isEqualTo(HoldReason.UNDERPAID);
    assertThat(load(id)).isEqualTo(held);
  }

  @Test
  @DisplayName("[F2 3.4] a reorg keeps the transaction, marked as reverted")
  void storesTheRevertedTransaction() {
    UUID id = awaitingPayment("order-1");
    applyPayinEvent.apply(id, transfer("0xhash", 100, AMOUNT));

    Payin reverted = applyPayinEvent.apply(id, REORG);

    assertThat(load(id)).isEqualTo(reverted);
    assertThat(load(id).reorgDetected()).isTrue();
    assertThat(rows("transactions")).hasSize(1);
  }

  @Test
  @DisplayName("[F2 3.4] another transfer becomes the current one and the reverted one stays")
  void keepsBothTransactionsAfterAReorg() {
    UUID id = awaitingPayment("order-1");
    applyPayinEvent.apply(id, transfer("0xfirst", 100, AMOUNT));
    applyPayinEvent.apply(id, REORG);

    applyPayinEvent.apply(id, transfer("0xsecond", 200, AMOUNT));

    assertThat(load(id).transaction().txHash()).isEqualTo("0xsecond");
    assertThat(load(id).transaction().reverted()).isFalse();
    assertThat(rows("transactions"))
        .extracting(row -> row.get("tx_hash"), row -> row.get("reverted"))
        .containsExactly(
            tuple("0xfirst", true),
            tuple("0xsecond", false));
  }

  @Test
  @DisplayName("[F2 4.2] a reverted transfer that reappears updates its own row")
  void updatesTheRowOfATransferThatReappears() {
    UUID id = awaitingPayment("order-1");
    applyPayinEvent.apply(id, transfer("0xhash", 100, AMOUNT));
    applyPayinEvent.apply(id, confirmations(3));
    applyPayinEvent.apply(id, REORG);

    applyPayinEvent.apply(id, transfer("0xhash", 105, AMOUNT));

    assertThat(rows("transactions")).hasSize(1);
    assertThat(load(id).status()).isEqualTo(PayinStatus.DETECTED);
    assertThat(load(id).transaction().block()).isEqualTo(105);
    assertThat(load(id).transaction().confirmations()).isZero();
    assertThat(load(id).transaction().reverted()).isFalse();
  }

  @Test
  @DisplayName("[F2 4.1] a repeated transfer changes no row")
  void repeatedTransferChangesNoRow() {
    UUID id = awaitingPayment("order-1");
    applyPayinEvent.apply(id, transfer("0xhash", 100, AMOUNT));
    applyPayinEvent.apply(id, confirmations(3));
    var before =
        List.of(rows("payins"), rows("transactions"), rows("payin_status_history"));

    applyPayinEvent.apply(id, transfer("0xhash", 100, AMOUNT));

    assertThat(List.of(rows("payins"), rows("transactions"), rows("payin_status_history")))
        .isEqualTo(before);
  }

  @Test
  @DisplayName("[F2 2.1] expires only overdue orders that wait for a payment")
  void expiresOnlyOverdueOrders() {
    UUID overdue = awaitingPayment("overdue");
    setOverdue(overdue);
    UUID onTime = awaitingPayment("on-time");
    UUID paid = awaitingPayment("paid");
    applyPayinEvent.apply(paid, transfer("0xhash", 100, AMOUNT));
    setOverdue(paid);

    expirePayins.expire();

    assertThat(load(overdue).status()).isEqualTo(PayinStatus.EXPIRED);
    assertThat(load(overdue).version()).isEqualTo(3);
    assertThat(load(onTime).status()).isEqualTo(PayinStatus.AWAITING_PAYMENT);
    assertThat(load(paid).status()).isEqualTo(PayinStatus.DETECTED);
    assertThat(
            jdbc.sql("SELECT status FROM payin_status_history WHERE payin_id = ? ORDER BY version")
                .param(overdue)
                .query(String.class)
                .list())
        .containsExactly("CREATED", "AWAITING_PAYMENT", "EXPIRED");
  }
}
