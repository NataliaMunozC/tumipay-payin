package com.tumipay.payin.application;

/** Input port: expires the orders whose time to pay ended without a transfer. */
public interface ExpirePayins {

  void expire();
}
