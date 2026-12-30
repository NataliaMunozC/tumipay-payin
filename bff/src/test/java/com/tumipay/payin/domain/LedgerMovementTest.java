package com.tumipay.payin.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigInteger;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class LedgerMovementTest {

  private static final Instant NOW = Instant.parse("2026-12-30T15:00:00Z");
  private static final Amount AMOUNT = new Amount(new BigInteger("125500000"));

  private static final PayinEvent ASSIGN = new PayinEvent.AddressAssigned("0xdeposit");
  private static final PayinEvent DETECT =
      new PayinEvent.PaymentDetected("0xhash", 100L, "0xpayer", AMOUNT.value());
  private static final PayinEvent CONFIRM = new PayinEvent.ConfirmationsAdded(5);
  private static final PayinEvent SETTLE = new PayinEvent.Settled();
  private static final PayinEvent REORG = new PayinEvent.Reorged();

  private static Payin created() {
    return new Payin(
        UUID.randomUUID(), "PAY-0000000000", "token", PayinStatus.CREATED, 1, AMOUNT, "USDC",
        "POLYGON", 5, 30, null, null, null, null);
  }

  private static Payin after(PayinEvent... events) {
    Payin payin = created();
    for (PayinEvent event : events) {
      payin = payin.apply(event, NOW);
    }
    return payin;
  }

  @Test
  @DisplayName("[F3 1.1] settling an order credits its amount")
  void settlingCredits() {
    Payin confirmed = after(ASSIGN, DETECT, CONFIRM);

    assertThat(LedgerMovement.between(confirmed, confirmed.apply(SETTLE, NOW)))
        .contains(new LedgerMovement(LedgerMovement.Type.CREDIT, AMOUNT));
  }

  @Test
  @DisplayName("[F3 1.2] a reorg of a settled order reverses the same amount")
  void revertingASettledOrderReverses() {
    Payin settled = after(ASSIGN, DETECT, CONFIRM, SETTLE);

    assertThat(LedgerMovement.between(settled, settled.apply(REORG, NOW)))
        .contains(new LedgerMovement(LedgerMovement.Type.REVERSAL, AMOUNT));
  }

  @Test
  @DisplayName("[F3 1.1] [F3 1.2] any other change moves nothing, including a reorg before settling")
  void otherChangesMoveNothing() {
    List<PayinEvent> events = List.of(ASSIGN, DETECT, REORG, DETECT, CONFIRM, REORG);
    Payin before = created();
    for (PayinEvent event : events) {
      Payin after = before.apply(event, NOW);
      assertThat(LedgerMovement.between(before, after)).as(event.toString()).isEmpty();
      before = after;
    }

    Payin late = after(ASSIGN, new PayinEvent.Expired());
    assertThat(LedgerMovement.between(late, late.apply(DETECT, NOW))).isEmpty();

    Payin confirmed = after(ASSIGN, DETECT, CONFIRM);
    assertThat(LedgerMovement.between(confirmed, confirmed.apply(new PayinEvent.Failed(), NOW)))
        .isEmpty();
  }
}
