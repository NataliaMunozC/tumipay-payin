package com.tumipay.payin.application;

/** Output port: tells whoever follows an order that it changed. Never throws. */
public interface PaymentUpdates {

  void publish(String linkToken, PaymentView view);
}
