package com.tumipay.payin.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.tumipay.payin.domain.Amount;
import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinEvent;
import com.tumipay.payin.domain.PayinStatus;
import java.math.BigInteger;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PaymentViewsTest {

  private static final Instant NOW = Instant.parse("2026-12-29T15:00:00Z");

  private final PaymentViews views =
      new PaymentViews(
          new AssetCatalog(List.of(new Asset("USDC", List.of(new AssetNetwork("POLYGON", 6, 5))))),
          new BlockExplorers(Map.of("POLYGON", "https://explorer.example")),
          new PaymentUris(
              Map.of("POLYGON", 80002L), Map.of("USDC", Map.of("POLYGON", "0xcontract"))),
          Clock.fixed(NOW, ZoneOffset.UTC));

  private static Payin after(PayinEvent... events) {
    Payin payin =
        new Payin(
            UUID.randomUUID(),
            "PAY-0000000000",
            "token",
            PayinStatus.CREATED,
            1,
            new Amount(BigInteger.TEN),
            "USDC",
            "POLYGON",
            5,
            30,
            null,
            null,
            null,
            null);
    for (PayinEvent event : events) {
      payin = payin.apply(event, NOW);
    }
    return payin;
  }

  private static PayinEvent assigned() {
    return new PayinEvent.AddressAssigned("0xdeposit");
  }

  private static PayinEvent detected(long amount) {
    return new PayinEvent.PaymentDetected("0xhash", 100L, "0xpayer", BigInteger.valueOf(amount));
  }

  private static PayinEvent confirmed() {
    return new PayinEvent.ConfirmationsAdded(5);
  }

  @Test
  @DisplayName("[F2 8.1] only an order that waits for its first payment has a payment_uri")
  void onlyAnAwaitingOrderHasAPaymentUri() {
    assertThat(views.of(after(assigned())).paymentUri())
        .isEqualTo("ethereum:0xcontract@80002/transfer?address=0xdeposit&uint256=10");

    for (Payin other :
        List.of(
            after(),
            after(assigned(), detected(10)),
            after(assigned(), detected(10), confirmed()),
            after(assigned(), detected(10), confirmed(), new PayinEvent.Settled()),
            after(assigned(), detected(9), confirmed()),
            after(assigned(), new PayinEvent.Expired()),
            after(new PayinEvent.Failed()))) {
      assertThat(views.of(other).paymentUri()).as("%s", other.status()).isNull();
    }
  }

  @Test
  @DisplayName("[F2 3.6] [F2 3.9] [F2 8.1] after a reorg it is reported, without transaction or URI")
  void reportsAReorg() {
    Payin reorged =
        after(
            assigned(), detected(10), new PayinEvent.ConfirmationsAdded(2), new PayinEvent.Reorged());

    PaymentView view = views.of(reorged);

    assertThat(view.status()).isEqualTo(PayinStatus.AWAITING_PAYMENT);
    assertThat(view.reorgDetected()).isTrue();
    assertThat(view.txHash()).isNull();
    assertThat(view.explorerUrl()).isNull();
    assertThat(view.confirmations()).isZero();
    assertThat(view.paymentUri()).isNull();
  }

  @Test
  @DisplayName("[F2 3.6] no other order reports a reorg")
  void doesNotReportAReorgOtherwise() {
    assertThat(views.of(after(assigned())).reorgDetected()).isFalse();
    assertThat(views.of(after(assigned(), detected(10))).reorgDetected()).isFalse();
  }

  @Test
  @DisplayName("[F2 9.1] an order on hold has its reason, and keeps its transaction")
  void includesTheHoldReason() {
    PaymentView view = views.of(after(assigned(), detected(9), confirmed()));

    assertThat(view.status()).isEqualTo(PayinStatus.ON_HOLD);
    assertThat(view.holdReason()).isEqualTo(HoldReason.UNDERPAID);
    assertThat(view.txHash()).isEqualTo("0xhash");
    assertThat(view.explorerUrl()).isEqualTo("https://explorer.example/tx/0xhash");
    assertThat(views.of(after(assigned(), detected(10), confirmed())).holdReason()).isNull();
  }

  @Test
  @DisplayName("[F2 3.9] [F2 9.1] an order held by a reorg does not show the reverted transaction")
  void hidesARevertedTransactionOnHold() {
    PaymentView view =
        views.of(
            after(
                assigned(),
                detected(10),
                confirmed(),
                new PayinEvent.Settled(),
                new PayinEvent.Reorged()));

    assertThat(view.holdReason()).isEqualTo(HoldReason.REVERTED);
    assertThat(view.reorgDetected()).isFalse();
    assertThat(view.txHash()).isNull();
    assertThat(view.explorerUrl()).isNull();
    assertThat(view.confirmations()).isZero();
  }
}
