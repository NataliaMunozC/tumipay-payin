package com.tumipay.payin.application;

import java.util.List;

/** Use case: the balance of a merchant in every asset of the catalog. */
public interface GetBalances {

  List<Balance> of(String merchantId);
}
