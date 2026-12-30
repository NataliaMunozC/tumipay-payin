package com.tumipay.payin.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.domain.PayinEvent;
import java.math.BigDecimal;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class LedgerIT {

  private static final String AMOUNT = "125500000";

  @Autowired CreatePayin createPayin;
  @Autowired ApplyPayinEvent applyPayinEvent;
  @Autowired JdbcClient jdbc;

  @BeforeEach
  void emptyTables() {
    jdbc.sql(
            "TRUNCATE ledger_entries, idempotency_keys, transactions, payin_status_history, payins")
        .update();
  }

  private UUID confirmed() {
    var payer = new CreatePayinCommand.Payer("CC", "1000000", "Payer Demo", "payer@example.com");
    UUID id =
        createPayin
            .create(
                "merchant-1",
                "key-1",
                new CreatePayinCommand(
                    "order-1", AMOUNT, "USDC", "POLYGON", "CO", payer, null, null, null, null))
            .payinId();
    applyPayinEvent.apply(id, new PayinEvent.AddressAssigned("0xdeposit"));
    applyPayinEvent.apply(
        id, new PayinEvent.PaymentDetected("0xhash", 100, "0xpayer", new BigInteger(AMOUNT)));
    applyPayinEvent.apply(id, new PayinEvent.ConfirmationsAdded(5));
    return id;
  }

  private void insertCredit(UUID id) {
    jdbc.sql(
            """
            INSERT INTO ledger_entries (
              payin_id, merchant_id, asset, network, type, amount, created_at)
            VALUES (?, 'merchant-1', 'USDC', 'POLYGON', 'CREDIT', 1, now())
            """)
        .param(id)
        .update();
  }

  private List<Map<String, Object>> rows(String table) {
    return jdbc.sql("SELECT * FROM " + table + " ORDER BY 1, 2").query().listOfRows();
  }

  @Test
  @DisplayName("[F3 1.1] [F3 1.2] settling stores one credit, and a later reorg one reversal")
  void storesTheCreditAndTheReversal() {
    UUID id = confirmed();
    assertThat(rows("ledger_entries")).isEmpty();

    applyPayinEvent.apply(id, new PayinEvent.Settled());
    assertThat(rows("ledger_entries"))
        .singleElement()
        .satisfies(
            entry ->
                assertThat(entry)
                    .containsEntry("payin_id", id)
                    .containsEntry("merchant_id", "merchant-1")
                    .containsEntry("asset", "USDC")
                    .containsEntry("network", "POLYGON")
                    .containsEntry("type", "CREDIT")
                    .containsEntry("amount", new BigDecimal(AMOUNT)));

    applyPayinEvent.apply(id, new PayinEvent.Reorged());
    assertThat(rows("ledger_entries"))
        .extracting(entry -> entry.get("type"), entry -> entry.get("amount"))
        .containsExactlyInAnyOrder(
            tuple("CREDIT", new BigDecimal(AMOUNT)), tuple("REVERSAL", new BigDecimal(AMOUNT)));
  }

  @Test
  @DisplayName("[F3 1.3] if the entry cannot be stored, the order does not change")
  void undoesTheChangeIfTheEntryFails() {
    UUID id = confirmed();
    insertCredit(id);
    var before = List.of(rows("payins"), rows("payin_status_history"), rows("ledger_entries"));

    assertThatThrownBy(() -> applyPayinEvent.apply(id, new PayinEvent.Settled()))
        .isInstanceOf(DataIntegrityViolationException.class);

    assertThat(List.of(rows("payins"), rows("payin_status_history"), rows("ledger_entries")))
        .isEqualTo(before);
  }

  @Test
  @DisplayName("[F3 1.4] the table rejects a second entry of the same type for an order")
  void rejectsASecondEntryOfTheSameType() {
    UUID id = confirmed();
    insertCredit(id);

    assertThatThrownBy(() -> insertCredit(id)).isInstanceOf(DuplicateKeyException.class);
  }
}
