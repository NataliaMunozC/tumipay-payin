package com.tumipay.payin.application;

import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinStatus;
import com.tumipay.payin.domain.Transaction;
import java.time.Clock;

/** Builds the public view of an order, the same for a request and for the real-time channel. */
public final class PaymentViews {

  private final AssetCatalog catalog;
  private final BlockExplorers explorers;
  private final PaymentUris uris;
  private final Clock clock;

  public PaymentViews(
      AssetCatalog catalog, BlockExplorers explorers, PaymentUris uris, Clock clock) {
    this.catalog = catalog;
    this.explorers = explorers;
    this.uris = uris;
    this.clock = clock;
  }

  public PaymentView of(Payin payin) {
    // The network removed a reverted transaction, so the payer must not see it as theirs.
    Transaction transaction =
        payin.transaction() == null || payin.transaction().reverted() ? null : payin.transaction();
    String txHash = transaction == null ? null : transaction.txHash();
    return new PaymentView(
        payin.reference(),
        payin.status(),
        payin.version(),
        payin.amount().value(),
        payin.asset(),
        catalog.find(payin.asset(), payin.network()).orElseThrow().decimals(),
        payin.network(),
        payin.depositAddress(),
        // Only networks that need a memo have one; none of the current ones does.
        null,
        transaction == null ? 0 : transaction.confirmations(),
        payin.requiredConfirmations(),
        txHash,
        txHash == null ? null : explorers.transactionUrl(payin.network(), txHash),
        payin.expiresAt(),
        clock.instant(),
        paymentUri(payin),
        payin.holdReason(),
        payin.reorgDetected());
  }

  /** After a reorg there is none: the payer already sent the transfer once. */
  private String paymentUri(Payin payin) {
    return payin.status() == PayinStatus.AWAITING_PAYMENT && !payin.reorgDetected()
        ? uris.transfer(
            payin.asset(), payin.network(), payin.depositAddress(), payin.amount().value())
        : null;
  }
}
