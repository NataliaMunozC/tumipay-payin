package com.tumipay.payin.application;

import com.tumipay.payin.domain.LedgerMovement;
import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinEvent;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

/**
 * Loads, changes and stores an order in one transaction, with the order locked. Two events for the
 * same order are applied one after the other. Its movement in the ledger, if any, belongs to the same
 * transaction. The change is published only once it is committed.
 */
public final class ApplyPayinEventService implements ApplyPayinEvent {

  private record Outcome(Payin payin, boolean changed) {}

  private final PayinRepository payins;
  private final Ledger ledger;
  private final TransactionRunner transactions;
  private final PaymentViews views;
  private final PaymentUpdates updates;
  private final PayinChanges changes;
  private final Clock clock;

  public ApplyPayinEventService(
      PayinRepository payins,
      Ledger ledger,
      TransactionRunner transactions,
      PaymentViews views,
      PaymentUpdates updates,
      PayinChanges changes,
      Clock clock) {
    this.payins = payins;
    this.ledger = ledger;
    this.transactions = transactions;
    this.views = views;
    this.updates = updates;
    this.changes = changes;
    this.clock = clock;
  }

  @Override
  public Payin apply(UUID payinId, PayinEvent event) {
    Outcome outcome = transactions.run(() -> store(payinId, event));
    Payin payin = outcome.payin();
    if (outcome.changed()) {
      updates.publish(payin.linkToken(), views.of(payin));
      changes.publish(payin.id(), payin.version());
    }
    return payin;
  }

  private Outcome store(UUID payinId, PayinEvent event) {
    Payin current = payins.findForUpdate(payinId).orElseThrow(PayinNotFoundException::new);
    Instant now = clock.instant();
    Payin next = current.apply(event, now);
    // A repeated transfer returns the same order.
    boolean changed = next != current;
    if (changed) {
      payins.save(next);
      LedgerMovement.between(current, next)
          .ifPresent(movement -> ledger.record(next.id(), movement, now));
    }
    return new Outcome(next, changed);
  }
}
