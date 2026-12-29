package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.Asset;
import com.tumipay.payin.application.AssetNetwork;
import com.tumipay.payin.application.ListAssets;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;

/** The catalog that the order form offers. */
@RestController
class AssetController {

  record Catalog(List<AssetBody> assets) {}

  record AssetBody(String asset, List<NetworkBody> networks) {

    static AssetBody of(Asset asset) {
      return new AssetBody(
          asset.asset(), asset.networks().stream().map(NetworkBody::of).toList());
    }
  }

  @JsonNaming(SnakeCaseStrategy.class)
  record NetworkBody(String network, int decimals, int requiredConfirmations) {

    static NetworkBody of(AssetNetwork network) {
      return new NetworkBody(
          network.network(), network.decimals(), network.requiredConfirmations());
    }
  }

  private final ListAssets assets;

  AssetController(ListAssets assets) {
    this.assets = assets;
  }

  @GetMapping("/api/assets")
  Catalog list() {
    return new Catalog(assets.list().stream().map(AssetBody::of).toList());
  }
}
