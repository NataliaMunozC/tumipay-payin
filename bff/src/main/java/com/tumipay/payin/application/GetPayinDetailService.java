package com.tumipay.payin.application;

import java.util.UUID;

public final class GetPayinDetailService implements GetPayinDetail {

  private final ConsoleQueries queries;

  public GetPayinDetailService(ConsoleQueries queries) {
    this.queries = queries;
  }

  @Override
  public PayinDetail of(String merchantId, String payinId) {
    return queries.payin(merchantId, parse(payinId)).orElseThrow(PayinNotFoundException::new);
  }

  private static UUID parse(String payinId) {
    try {
      return UUID.fromString(payinId);
    } catch (IllegalArgumentException malformed) {
      throw new PayinNotFoundException();
    }
  }
}
