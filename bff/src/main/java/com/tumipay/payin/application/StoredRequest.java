package com.tumipay.payin.application;

import java.util.UUID;

/** An earlier request that holds an idempotency key. */
public record StoredRequest(String requestHash, UUID payinId) {}
