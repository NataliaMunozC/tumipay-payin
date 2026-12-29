package com.tumipay.payin.infrastructure.config;

import com.tumipay.payin.application.Asset;
import com.tumipay.payin.application.AssetCatalog;
import com.tumipay.payin.application.AssetNetwork;
import com.tumipay.payin.application.BlockExplorers;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** The assets and networks that the BFF offers. */
@Configuration
public class AssetCatalogConfig {

  /** Apart from the catalog, which the API returns as it is. */
  @Bean
  public BlockExplorers blockExplorers() {
    return new BlockExplorers(
        Map.of("ETHEREUM", "https://etherscan.io", "POLYGON", "https://polygonscan.com"));
  }

  @Bean
  public AssetCatalog assetCatalog() {
    List<AssetNetwork> networks =
        List.of(new AssetNetwork("ETHEREUM", 6, 12), new AssetNetwork("POLYGON", 6, 5));
    return new AssetCatalog(List.of(new Asset("USDC", networks), new Asset("USDT", networks)));
  }
}
