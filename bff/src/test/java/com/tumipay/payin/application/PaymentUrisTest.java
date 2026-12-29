package com.tumipay.payin.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.tumipay.payin.infrastructure.config.AssetCatalogConfig;
import java.math.BigInteger;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PaymentUrisTest {

  /** More than {@code Long.MAX_VALUE}. */
  private static final BigInteger AMOUNT = new BigInteger("100000000000000000000000001");

  @Test
  @DisplayName("[F2 8.1] builds an EIP-681 transfer with contract, chain, address and exact amount")
  void buildsAnEip681Transfer() {
    PaymentUris uris =
        new PaymentUris(
            Map.of("POLYGON", 80002L), Map.of("USDC", Map.of("POLYGON", "0xcontract")));

    assertThat(uris.transfer("USDC", "POLYGON", "0xdeposit", AMOUNT))
        .isEqualTo(
            "ethereum:0xcontract@80002/transfer"
                + "?address=0xdeposit&uint256=100000000000000000000000001");
  }

  @Test
  @DisplayName("[F2 8.2] every asset has its own contract, on a test network")
  void usesTestNetworksOnly() {
    AssetCatalogConfig config = new AssetCatalogConfig();
    PaymentUris uris = config.paymentUris();
    Map<String, String> testChains = Map.of("ETHEREUM", "11155111", "POLYGON", "80002");
    List<Asset> assets = config.assetCatalog().list();
    Set<String> contracts = new HashSet<>();

    for (Asset asset : assets) {
      for (AssetNetwork network : asset.networks()) {
        String uri = uris.transfer(asset.asset(), network.network(), "0xdeposit", BigInteger.ONE);

        assertThat(uri)
            .matches(
                "ethereum:0x[0-9a-f]{40}@"
                    + testChains.get(network.network())
                    + "/transfer\\?address=0xdeposit&uint256=1");
        contracts.add(uri.substring(0, uri.indexOf('/')));
      }
    }
    assertThat(contracts).hasSize(4);
  }
}
