package com.tumipay.payin.application;

/** An idempotency key was sent again with different data. */
public final class IdempotencyKeyReusedException extends RuntimeException {}
