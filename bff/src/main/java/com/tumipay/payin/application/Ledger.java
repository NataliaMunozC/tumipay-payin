package com.tumipay.payin.application;

import com.tumipay.payin.domain.LedgerMovement;
import java.time.Instant;
import java.util.UUID;

/** Output port: the record of money movements. Entries are added, never edited or deleted. */
public interface Ledger {

  /**
   * Adds the movement of an order, inside the current transaction. Fails if the order already has one
   * of the same type.
   */
  void record(UUID payinId, LedgerMovement movement, Instant at);
}
