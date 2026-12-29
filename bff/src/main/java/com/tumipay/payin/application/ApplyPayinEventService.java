package com.tumipay.payin.application;

import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinEvent;
import java.time.Clock;
import java.util.UUID;

/**
 * Loads, changes and stores an order in one transaction, with the order locked. Two events for the
 * same order are applied one after the other.
 */
public final class ApplyPayinEventService implements ApplyPayinEvent {

  private final PayinRepository payins;
  private final TransactionRunner transactions;
  private final Clock clock;

  public ApplyPayinEventService(
      PayinRepository payins, TransactionRunner transactions, Clock clock) {
    this.payins = payins;
    this.transactions = transactions;
    this.clock = clock;
  }

  @Override
  public Payin apply(UUID payinId, PayinEvent event) {
    return transactions.run(
        () -> {
          Payin current = payins.findForUpdate(payinId).orElseThrow(PayinNotFoundException::new);
          Payin changed = current.apply(event, clock.instant());
          // A repeated transfer returns the same order.
          if (changed != current) {
            payins.save(changed);
          }
          return changed;
        });
  }
}
