package com.tumipay.payin.application;

import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinEvent;
import java.time.Clock;
import java.util.UUID;

/**
 * Loads, changes and stores an order in one transaction, with the order locked. Two events for the
 * same order are applied one after the other. The change is published only once it is committed.
 */
public final class ApplyPayinEventService implements ApplyPayinEvent {

  private record Outcome(Payin payin, boolean changed) {}

  private final PayinRepository payins;
  private final TransactionRunner transactions;
  private final PaymentViews views;
  private final PaymentUpdates updates;
  private final Clock clock;

  public ApplyPayinEventService(
      PayinRepository payins,
      TransactionRunner transactions,
      PaymentViews views,
      PaymentUpdates updates,
      Clock clock) {
    this.payins = payins;
    this.transactions = transactions;
    this.views = views;
    this.updates = updates;
    this.clock = clock;
  }

  @Override
  public Payin apply(UUID payinId, PayinEvent event) {
    Outcome outcome = transactions.run(() -> store(payinId, event));
    Payin payin = outcome.payin();
    if (outcome.changed()) {
      updates.publish(payin.linkToken(), views.of(payin));
    }
    return payin;
  }

  private Outcome store(UUID payinId, PayinEvent event) {
    Payin current = payins.findForUpdate(payinId).orElseThrow(PayinNotFoundException::new);
    Payin next = current.apply(event, clock.instant());
    // A repeated transfer returns the same order.
    boolean changed = next != current;
    if (changed) {
      payins.save(next);
    }
    return new Outcome(next, changed);
  }
}
