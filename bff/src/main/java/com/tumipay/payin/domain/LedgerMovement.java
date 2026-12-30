package com.tumipay.payin.domain;

import java.util.Optional;

/** What a change of an order adds to the ledger. */
public record LedgerMovement(Type type, Amount amount) {

  public enum Type {
    CREDIT,
    REVERSAL
  }

  /**
   * The movement that takes an order from one state to the next: a credit when it is settled, and a
   * reversal when a reorg takes it out of there.
   */
  public static Optional<LedgerMovement> between(Payin before, Payin after) {
    boolean wasSettled = before.status() == PayinStatus.SETTLED;
    boolean isSettled = after.status() == PayinStatus.SETTLED;
    if (wasSettled == isSettled) {
      return Optional.empty();
    }
    return Optional.of(
        new LedgerMovement(isSettled ? Type.CREDIT : Type.REVERSAL, after.amount()));
  }
}
