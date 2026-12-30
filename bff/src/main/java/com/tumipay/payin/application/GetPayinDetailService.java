package com.tumipay.payin.application;

import java.util.UUID;

public final class GetPayinDetailService implements GetPayinDetail {

  private final ConsoleQueries queries;

  public GetPayinDetailService(ConsoleQueries queries) {
    this.queries = queries;
  }

  @Override
  public PayinDetail of(String merchantId, UUID payinId) {
    return queries.payin(merchantId, payinId).orElseThrow(PayinNotFoundException::new);
  }

  @Override
  public int versionOf(String merchantId, UUID payinId) {
    return queries.version(merchantId, payinId).orElseThrow(PayinNotFoundException::new);
  }
}
