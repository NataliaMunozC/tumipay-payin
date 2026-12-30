package com.tumipay.payin.application;

import java.util.List;

/** An asset and the networks that support it. */
public record Asset(String asset, List<AssetNetwork> networks) {

  public Asset {
    networks = List.copyOf(networks);
  }
}
