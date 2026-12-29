package com.tumipay.payin.infrastructure.security;

import java.io.Serializable;
import java.security.Principal;

/**
 * The only merchant of the simulated login. {@code getName()} is the merchant id that use cases
 * receive; it is serializable because it lives in the session.
 */
public record DemoMerchant(String id, String displayName) implements Principal, Serializable {

  public static final DemoMerchant INSTANCE = new DemoMerchant("demo-merchant", "Comercio Demo");

  @Override
  public String getName() {
    return id;
  }
}
