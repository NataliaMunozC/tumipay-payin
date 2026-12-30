package com.tumipay.payin.application;

import java.util.Optional;
import java.util.UUID;

/** Output port: the idempotency keys each merchant has used. */
public interface IdempotencyStore {

  /**
   * Claims the key for this request. Returns empty if the key was free, or the earlier request that
   * holds it. If another transaction is claiming it, waits for that one to end.
   */
  Optional<StoredRequest> claim(String merchantId, String key, String requestHash);

  /** Links a claimed key to the order it created. */
  void complete(String merchantId, String key, UUID payinId);
}
