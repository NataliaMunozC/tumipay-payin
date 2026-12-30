package com.tumipay.payin.domain;

public enum PayinStatus {
  CREATED,
  AWAITING_PAYMENT,
  DETECTED,
  CONFIRMED,
  SETTLED,
  EXPIRED,
  ON_HOLD,
  FAILED
}
