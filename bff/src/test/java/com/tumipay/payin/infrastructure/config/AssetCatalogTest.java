package com.tumipay.payin.infrastructure.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import com.tumipay.payin.application.Asset;
import com.tumipay.payin.application.AssetCatalog;
import com.tumipay.payin.application.AssetNetwork;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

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

  private static AssetCatalog catalogWithDifferentDecimals() {
    return new AssetCatalog(
        List.of(
            new Asset("USDT", List.of(new AssetNetwork("ETHEREUM", 6, 12))),
            new Asset(
                "USDC",
                List.of(new AssetNetwork("ETHEREUM", 6, 12), new AssetNetwork("POLYGON", 18, 5)))));
  }

  @Test
  @DisplayName("[F3 1.7] rejects an asset whose networks have different decimals, and names it")
  void rejectsDifferentDecimals() {
    assertThatThrownBy(AssetCatalogTest::catalogWithDifferentDecimals)
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("USDC")
        .hasMessageContaining("decimals")
        .hasMessageNotContaining("USDT");
  }

  @Test
  @DisplayName("[F3 1.7] the application does not start with that catalog, and says why")
  void doesNotStartWithDifferentDecimals() {
    new ApplicationContextRunner()
        .withBean(AssetCatalog.class, AssetCatalogTest::catalogWithDifferentDecimals)
        .run(
            context ->
                assertThat(context)
                    .getFailure()
                    .rootCause()
                    .hasMessageContaining("USDC")
                    .hasMessageContaining("decimals"));
  }
}
