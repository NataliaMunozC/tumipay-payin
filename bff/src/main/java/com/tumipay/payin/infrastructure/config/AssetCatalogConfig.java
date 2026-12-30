package com.tumipay.payin.infrastructure.config;

import com.tumipay.payin.application.Asset;
import com.tumipay.payin.application.AssetCatalog;
import com.tumipay.payin.application.AssetNetwork;
import com.tumipay.payin.application.BlockExplorers;
import com.tumipay.payin.application.PaymentUris;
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
        Map.of(
            "ETHEREUM", "https://sepolia.etherscan.io",
            "POLYGON", "https://amoy.polygonscan.com"));
  }

  /**
   * Test networks (Sepolia and Amoy) and made-up contracts: scanning a QR code cannot move real
   * funds.
   */
  @Bean
  public PaymentUris paymentUris() {
    return new PaymentUris(
        Map.of("ETHEREUM", 11155111L, "POLYGON", 80002L),
        Map.of(
            "USDC",
            Map.of(
                "ETHEREUM", "0x00000000000000000000000000000000de300001",
                "POLYGON", "0x00000000000000000000000000000000de300002"),
            "USDT",
            Map.of(
                "ETHEREUM", "0x00000000000000000000000000000000de300003",
                "POLYGON", "0x00000000000000000000000000000000de300004")));
  }

  @Bean
  public AssetCatalog assetCatalog() {
    List<AssetNetwork> networks =
        List.of(new AssetNetwork("ETHEREUM", 6, 12), new AssetNetwork("POLYGON", 6, 5));
    return new AssetCatalog(List.of(new Asset("USDC", networks), new Asset("USDT", networks)));
  }
}
