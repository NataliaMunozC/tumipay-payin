package com.tumipay.payin.domain;

import java.math.BigInteger;

/** A positive amount in the minor units of an asset. */
public record Amount(BigInteger value) {

  public Amount {
    if (value == null || value.signum() <= 0) {
      throw new IllegalArgumentException("An amount must be positive");
    }
  }
}
