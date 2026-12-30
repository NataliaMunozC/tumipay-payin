package com.tumipay.payin.application;

import java.util.UUID;

/** Output port: tells the merchant who follows an order its new version. Never throws. */
public interface PayinChanges {

  void publish(UUID payinId, int version);
}
