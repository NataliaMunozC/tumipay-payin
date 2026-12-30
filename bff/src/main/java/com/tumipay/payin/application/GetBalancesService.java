package com.tumipay.payin.application;

import java.math.BigInteger;
import java.util.List;
import java.util.Map;

/** Completes with zeros the assets that have no entries in the ledger. */
public final class GetBalancesService implements GetBalances {

  private final ConsoleQueries queries;
  private final AssetCatalog catalog;

  public GetBalancesService(ConsoleQueries queries, AssetCatalog catalog) {
    this.queries = queries;
    this.catalog = catalog;
  }

  @Override
  public List<Balance> of(String merchantId) {
    Map<String, BigInteger> amounts = queries.balances(merchantId);
    return catalog.list().stream()
        .map(
            asset ->
                new Balance(
                    asset.asset(),
                    amounts.getOrDefault(asset.asset(), BigInteger.ZERO),
                    // The catalog guarantees that all the networks have the same.
                    asset.networks().getFirst().decimals()))
        .toList();
  }
}
