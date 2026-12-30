package com.tumipay.payin.application;

/**
 * Stable code of an invalid field, as in {@code FieldErrorCode} of the contract.
 * {@code TOO_MANY_DECIMALS} is missing on purpose: only the browser produces it.
 */
public enum FieldErrorCode {
  REQUIRED,
  NOT_POSITIVE,
  INVALID_FORMAT,
  OUT_OF_RANGE,
  UNSUPPORTED_VALUE
}
