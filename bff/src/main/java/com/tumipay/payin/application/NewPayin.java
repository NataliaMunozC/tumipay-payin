package com.tumipay.payin.application;

import java.time.Instant;

/** An order that is not stored yet. {@code order} is already validated. */
public record NewPayin(
    String merchantId,
    String reference,
    String linkToken,
    CreatePayinCommand order,
    Instant createdAt) {}
