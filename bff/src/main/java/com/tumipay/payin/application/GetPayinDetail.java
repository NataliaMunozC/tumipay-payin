package com.tumipay.payin.application;

import java.util.UUID;

/**
 * Use case: everything about one order of a merchant. Both methods throw {@link
 * PayinNotFoundException} if the merchant does not have that order.
 */
public interface GetPayinDetail {

  PayinDetail of(String merchantId, UUID payinId);

  /** Only its current version, to know whether a detail is up to date. */
  int versionOf(String merchantId, UUID payinId);
}
