package com.tumipay.payin.domain;

/** Why an order is {@code ON_HOLD}. */
public enum HoldReason {
  UNDERPAID,
  OVERPAID,
  LATE,
  REVERTED
}
