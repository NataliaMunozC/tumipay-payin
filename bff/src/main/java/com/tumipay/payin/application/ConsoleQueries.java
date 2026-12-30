package com.tumipay.payin.application;

import java.math.BigInteger;
import java.util.Map;

/**
 * Output port: what the console reads. Apart from {@link PayinRepository}, which is for changes. Every
 * method returns only what belongs to the merchant.
 */
public interface ConsoleQueries {

  /** Credits minus reversals per asset. An asset without entries is missing. */
  Map<String, BigInteger> balances(String merchantId);
}
