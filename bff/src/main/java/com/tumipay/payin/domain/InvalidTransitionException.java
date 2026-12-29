package com.tumipay.payin.domain;

/** The event does not apply to the current state of the order. */
public class InvalidTransitionException extends RuntimeException {

  public InvalidTransitionException(PayinStatus status, PayinEvent event) {
    super(event.getClass().getSimpleName() + " does not apply to " + status);
  }
}
