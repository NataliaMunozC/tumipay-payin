package com.tumipay.payin.application;

import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.Transaction;
import java.time.Clock;

public final class GetPaymentViewService implements GetPaymentView {

  private final PayinRepository payins;
  private final AssetCatalog catalog;
  private final BlockExplorers explorers;
  private final Clock clock;

  public GetPaymentViewService(
      PayinRepository payins, AssetCatalog catalog, BlockExplorers explorers, Clock clock) {
    this.payins = payins;
    this.catalog = catalog;
    this.explorers = explorers;
    this.clock = clock;
  }

  @Override
  public PaymentView byToken(String token) {
    Payin payin = payins.findByToken(token).orElseThrow(PayinNotFoundException::new);
    Transaction transaction = payin.transaction();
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
        // Empty until the exception transitions and the QR code exist (T4 of tiempo-real).
        null,
        null,
        false);
  }
}
