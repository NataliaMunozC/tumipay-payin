package com.tumipay.payin.application;

/** No order matches. It takes no argument, so a link token cannot end up in a message. */
public final class PayinNotFoundException extends RuntimeException {

  public PayinNotFoundException() {
    super("Payin not found");
  }
}
