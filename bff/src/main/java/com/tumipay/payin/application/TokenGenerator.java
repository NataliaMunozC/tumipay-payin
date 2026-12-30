package com.tumipay.payin.application;

/** Output port: unpredictable tokens for payment links. */
public interface TokenGenerator {

  String next();
}
