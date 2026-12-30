package com.tumipay.payin.application;

/** Use case: everything about one order of a merchant. */
public interface GetPayinDetail {

  /**
   * @param payinId as it arrives: a malformed one belongs to no order
   * @throws PayinNotFoundException if the merchant does not have that order
   */
  PayinDetail of(String merchantId, String payinId);
}
