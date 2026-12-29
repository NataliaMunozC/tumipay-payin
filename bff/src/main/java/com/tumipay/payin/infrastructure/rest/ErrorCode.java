package com.tumipay.payin.infrastructure.rest;

/** Stable error code, as in {@code ErrorCode} of the contract. Later tasks add the rest. */
public enum ErrorCode {
  VALIDATION_ERROR,
  UNAUTHENTICATED,
  CSRF_INVALID,
  INTERNAL_ERROR
}
