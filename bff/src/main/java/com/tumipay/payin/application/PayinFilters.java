package com.tumipay.payin.application;

import com.tumipay.payin.domain.PayinStatus;
import java.time.Instant;

/**
 * What an order must match, all at once. A null value does not filter. The dates include the start
 * and exclude the end.
 */
public record PayinFilters(
    PayinStatus status,
    String asset,
    String network,
    Instant createdFrom,
    Instant createdTo,
    String search) {}
