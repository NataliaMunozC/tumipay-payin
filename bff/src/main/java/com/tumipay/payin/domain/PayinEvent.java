package com.tumipay.payin.domain;

import java.math.BigInteger;

/** Something that happened to an order. Sealed: these are the only events. */
public sealed interface PayinEvent {

  record AddressAssigned(String address) implements PayinEvent {}

  record PaymentDetected(String txHash, long block, String from, BigInteger amount)
      implements PayinEvent {}

  record ConfirmationsAdded(int count) implements PayinEvent {

    public ConfirmationsAdded {
      if (count < 1) {
        throw new IllegalArgumentException("A confirmation count must be 1 or more");
      }
    }
  }

  record Settled() implements PayinEvent {}

  /** The time to pay ended without a transfer. */
  record Expired() implements PayinEvent {}

  /** The network removed the transfer that had been observed. */
  record Reorged() implements PayinEvent {}

  /** An error that cannot be recovered. */
  record Failed() implements PayinEvent {}
}
