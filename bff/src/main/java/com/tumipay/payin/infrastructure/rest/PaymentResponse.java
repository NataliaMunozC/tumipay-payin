package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.PaymentView;
import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.PayinStatus;
import java.time.Instant;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;

/** Built field by field, so that a new field of the order is never published by accident. */
@JsonNaming(SnakeCaseStrategy.class)
record PaymentResponse(
    String reference,
    PayinStatus status,
    int version,
    String amount,
    String asset,
    int decimals,
    String network,
    String depositAddress,
    String addressMemo,
    int confirmations,
    int requiredConfirmations,
    String txHash,
    String explorerUrl,
    Instant expiresAt,
    Instant serverTime,
    String paymentUri,
    HoldReason holdReason,
    boolean reorgDetected) {

  static PaymentResponse of(PaymentView view) {
    return new PaymentResponse(
        view.reference(),
        view.status(),
        view.version(),
        view.amount().toString(),
        view.asset(),
        view.decimals(),
        view.network(),
        view.depositAddress(),
        view.addressMemo(),
        view.confirmations(),
        view.requiredConfirmations(),
        view.txHash(),
        view.explorerUrl(),
        view.expiresAt(),
        view.serverTime(),
        view.paymentUri(),
        view.holdReason(),
        view.reorgDetected());
  }
}
