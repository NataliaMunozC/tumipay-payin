package com.tumipay.payin.application;

import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.PayinStatus;
import java.math.BigInteger;
import java.time.Instant;

/** What anyone with the payment link may see: no payer data and no identifiers of the order. */
public record PaymentView(
    String reference,
    PayinStatus status,
    int version,
    BigInteger amount,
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
    boolean reorgDetected) {}
