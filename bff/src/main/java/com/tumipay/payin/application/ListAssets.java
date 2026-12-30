package com.tumipay.payin.application;

import java.util.List;

/** Input port: the supported assets and their networks. */
public interface ListAssets {

  List<Asset> list();
}
