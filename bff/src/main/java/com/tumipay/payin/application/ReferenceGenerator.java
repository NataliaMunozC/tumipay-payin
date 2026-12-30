package com.tumipay.payin.application;

/** Output port: readable order references. A reference grants no access. */
public interface ReferenceGenerator {

  String next();
}
