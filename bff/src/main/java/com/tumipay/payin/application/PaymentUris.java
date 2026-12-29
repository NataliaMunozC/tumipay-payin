package com.tumipay.payin.application;

import java.math.BigInteger;
import java.util.Map;

/**
 * The payment request of a QR code, as an EIP-681 URI. The chains and the token contracts come from
 * configuration.
 */
public final class PaymentUris {

  private final Map<String, Long> chainIds;
  private final Map<String, Map<String, String>> contracts;

  /**
   * @param chainIds the chain of each network
   * @param contracts the token contract of each asset, by network
   */
  public PaymentUris(Map<String, Long> chainIds, Map<String, Map<String, String>> contracts) {
    this.chainIds = Map.copyOf(chainIds);
    this.contracts = Map.copyOf(contracts);
  }

  /** A transfer of the amount, in minor units, to the address. */
  public String transfer(String asset, String network, String address, BigInteger amount) {
    return "ethereum:%s@%s/transfer?address=%s&uint256=%s"
        .formatted(contracts.get(asset).get(network), chainIds.get(network), address, amount);
  }
}
