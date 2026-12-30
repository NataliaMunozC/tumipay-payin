package com.tumipay.payin.infrastructure.rest;

/** Stable error code, as in {@code ErrorCode} of the contract. */
public enum ErrorCode {
  VALIDATION_ERROR,
  UNAUTHENTICATED,
  CSRF_INVALID,
  IDEMPOTENCY_KEY_REUSED,
  DUPLICATE_CLIENT_ORDER_ID,
  PAYIN_NOT_FOUND,
  INVALID_TRANSITION,
  INTERNAL_ERROR
}
