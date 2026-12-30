package com.tumipay.payin.application;

import java.util.List;
import java.util.Optional;

/** The supported combinations of asset and network. Its content comes from configuration. */
public final class AssetCatalog implements ListAssets {

  private final List<Asset> assets;

  /**
   * @throws IllegalArgumentException if an asset has networks with different decimals: its balance
   *     adds all of them, so they must share the same minor unit
   */
  public AssetCatalog(List<Asset> assets) {
    this.assets = List.copyOf(assets);
    for (Asset asset : assets) {
      List<Integer> decimals =
          asset.networks().stream().map(AssetNetwork::decimals).distinct().toList();
      if (decimals.size() != 1) {
        throw new IllegalArgumentException(
            "All the networks of " + asset.asset() + " must have the same decimals: " + decimals);
      }
    }
  }

  @Override
  public List<Asset> list() {
    return assets;
  }

  public Optional<AssetNetwork> find(String asset, String network) {
    return assets.stream()
        .filter(candidate -> candidate.asset().equals(asset))
        .flatMap(candidate -> candidate.networks().stream())
        .filter(candidate -> candidate.network().equals(network))
        .findFirst();
  }

  public boolean supportsAsset(String asset) {
    return assets.stream().anyMatch(candidate -> candidate.asset().equals(asset));
  }

  public boolean supportsNetwork(String network) {
    return assets.stream()
        .flatMap(candidate -> candidate.networks().stream())
        .anyMatch(candidate -> candidate.network().equals(network));
  }
}
