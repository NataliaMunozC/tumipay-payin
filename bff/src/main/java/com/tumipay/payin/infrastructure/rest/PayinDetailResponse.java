package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.BlockExplorers;
import com.tumipay.payin.application.PayinDetail;
import com.tumipay.payin.application.PayinSummary;
import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.PayinStatus;
import com.tumipay.payin.domain.Transaction;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;

/** Built field by field, so that a new field of the order is never published by accident. */
@JsonNaming(SnakeCaseStrategy.class)
record PayinDetailResponse(
    UUID payinId,
    String clientOrderId,
    String amount,
    int decimals,
    String asset,
    String network,
    PayinStatus status,
    HoldReason holdReason,
    int confirmations,
    int requiredConfirmations,
    Instant createdAt,
    int version,
    String reference,
    String paymentUrl,
    String depositAddress,
    Instant expiresAt,
    List<StatusChange> history,
    List<PayinTransaction> transactions) {

  @JsonNaming(SnakeCaseStrategy.class)
  record StatusChange(PayinStatus status, Instant changedAt) {}

  @JsonNaming(SnakeCaseStrategy.class)
  record PayinTransaction(
      String txHash,
      long block,
      String fromAddress,
      String amount,
      int confirmations,
      boolean reverted,
      String explorerUrl) {

    static PayinTransaction of(Transaction transaction, String explorerUrl) {
      return new PayinTransaction(
          transaction.txHash(),
          transaction.block(),
          transaction.from(),
          transaction.amount().value().toString(),
          transaction.confirmations(),
          transaction.reverted(),
          explorerUrl);
    }
  }

  static PayinDetailResponse of(
      PayinDetail detail, String publicBaseUrl, BlockExplorers explorers) {
    PayinSummary payin = detail.summary();
    return new PayinDetailResponse(
        payin.payinId(),
        payin.clientOrderId(),
        payin.amount().toString(),
        payin.decimals(),
        payin.asset(),
        payin.network(),
        payin.status(),
        payin.holdReason(),
        payin.confirmations(),
        payin.requiredConfirmations(),
        payin.createdAt(),
        detail.version(),
        detail.reference(),
        publicBaseUrl + "/pay/" + detail.linkToken(),
        detail.depositAddress(),
        detail.expiresAt(),
        detail.history().stream()
            .map(change -> new StatusChange(change.status(), change.changedAt()))
            .toList(),
        detail.transactions().stream()
            .map(
                transaction ->
                    PayinTransaction.of(
                        transaction,
                        explorers.transactionUrl(payin.network(), transaction.txHash())))
            .toList());
  }
}
