package com.tumipay.payin.infrastructure.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.tumipay.payin.application.Asset;
import com.tumipay.payin.application.AssetCatalog;
import com.tumipay.payin.application.AssetNetwork;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AssetCatalogTest {

  private final AssetCatalog catalog = new AssetCatalogConfig().assetCatalog();

  @Test
  @DisplayName("[2.1] offers USDC and USDT on ETHEREUM and POLYGON")
  void offersBothAssetsOnBothNetworks() {
    assertThat(catalog.list()).extracting(Asset::asset).containsExactly("USDC", "USDT");
    assertThat(catalog.list())
        .allSatisfy(
            asset ->
                assertThat(asset.networks())
                    .extracting(AssetNetwork::network, AssetNetwork::decimals)
                    .containsExactly(tuple("ETHEREUM", 6), tuple("POLYGON", 6)));
  }

  @Test
  @DisplayName("[2.5] requires 12 confirmations on ETHEREUM and 5 on POLYGON")
  void requiresConfirmationsPerNetwork() {
    for (String asset : new String[] {"USDC", "USDT"}) {
      assertThat(catalog.find(asset, "ETHEREUM"))
          .get()
          .extracting(AssetNetwork::requiredConfirmations)
          .isEqualTo(12);
      assertThat(catalog.find(asset, "POLYGON"))
          .get()
          .extracting(AssetNetwork::requiredConfirmations)
          .isEqualTo(5);
    }
  }
}
