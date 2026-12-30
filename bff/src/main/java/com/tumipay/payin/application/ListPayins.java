package com.tumipay.payin.application;

/** Use case: the orders of a merchant, page by page. */
public interface ListPayins {

  /** The filters and the position, as they arrive. A null value was not sent. */
  record Query(
      String status,
      String asset,
      String network,
      String createdFrom,
      String createdTo,
      String search,
      String after,
      String before) {}

  /**
   * @throws ValidationException if a filter is invalid, or the position is not an order of the
   *     merchant
   */
  PayinPage list(String merchantId, Query query);
}
