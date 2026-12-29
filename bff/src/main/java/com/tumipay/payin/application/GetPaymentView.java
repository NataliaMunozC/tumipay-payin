package com.tumipay.payin.application;

/** Input port: the public view of an order. */
public interface GetPaymentView {

  /**
   * @throws PayinNotFoundException if no order has that link token
   */
  PaymentView byToken(String token);
}
