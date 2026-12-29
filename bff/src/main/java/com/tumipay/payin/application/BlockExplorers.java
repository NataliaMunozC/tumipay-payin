package com.tumipay.payin.application;

import java.util.Map;

/** The block explorer of each network. Its content comes from configuration. */
public final class BlockExplorers {

  private final Map<String, String> baseUrls;

  public BlockExplorers(Map<String, String> baseUrls) {
    this.baseUrls = Map.copyOf(baseUrls);
  }

  public String transactionUrl(String network, String txHash) {
    return baseUrls.get(network) + "/tx/" + txHash;
  }
}
