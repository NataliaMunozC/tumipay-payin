package com.tumipay.payin.application;

import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.PayinStatus;
import java.math.BigInteger;
import java.time.Instant;
import java.util.UUID;

/** An order as its merchant sees it in the list. */
public record PayinSummary(
    UUID payinId,
    String clientOrderId,
    BigInteger amount,
    int decimals,
    String asset,
    String network,
    PayinStatus status,
    HoldReason holdReason,
    int confirmations,
    int requiredConfirmations,
    Instant createdAt) {}
