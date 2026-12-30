package com.tumipay.payin.domain;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A pay-in order. Immutable: applying an event returns a new one. */
public record Payin(
    UUID id,
    String reference,
    String linkToken,
    PayinStatus status,
    int version,
    Amount amount,
    String asset,
    String network,
    int requiredConfirmations,
    int expirationMinutes,
    String depositAddress,
    Instant expiresAt,
    Transaction transaction,
    HoldReason holdReason) {

  /** Whether the order waits for a payment again because a reorg removed its transfer. */
  public boolean reorgDetected() {
    return status == PayinStatus.AWAITING_PAYMENT && transaction != null && transaction.reverted();
  }

  /**
   * Returns the order after the event, with the next version. A transfer that is already recorded
   * changes nothing: it returns this same order.
   *
   * @throws InvalidTransitionException if the event does not apply to the current status
   */
  public Payin apply(PayinEvent event, Instant now) {
    return switch (event) {
      case PayinEvent.AddressAssigned assigned -> {
        require(event, PayinStatus.CREATED);
        yield next(
            PayinStatus.AWAITING_PAYMENT,
            assigned.address(),
            now.plus(Duration.ofMinutes(expirationMinutes)),
            transaction,
            null);
      }
      case PayinEvent.PaymentDetected detected -> {
        if (alreadyRecorded(detected.txHash())) {
          yield this;
        }
        require(event, PayinStatus.AWAITING_PAYMENT, PayinStatus.EXPIRED);
        Transaction transfer =
            new Transaction(
                detected.txHash(),
                detected.block(),
                detected.from(),
                new Amount(detected.amount()),
                0,
                false);
        // The time decides, not the status: the order may be overdue and not marked yet.
        yield status == PayinStatus.EXPIRED || isOverdue(now)
            ? hold(HoldReason.LATE, transfer)
            : next(PayinStatus.DETECTED, transfer);
      }
      case PayinEvent.ConfirmationsAdded added -> {
        require(event, PayinStatus.DETECTED);
        // Comparing against what is missing avoids an int overflow with huge counts.
        int missing = requiredConfirmations - transaction.confirmations();
        int total = transaction.confirmations() + Math.min(added.count(), missing);
        Transaction updated = transaction.withConfirmations(total);
        yield total == requiredConfirmations
            ? checkAmount(updated)
            : next(PayinStatus.DETECTED, updated);
      }
      case PayinEvent.Settled settled -> {
        require(event, PayinStatus.CONFIRMED);
        yield next(PayinStatus.SETTLED, transaction);
      }
      case PayinEvent.Expired expired -> {
        require(event, PayinStatus.AWAITING_PAYMENT);
        // Expired ahead of time, by the simulator: from now on, any transfer is late.
        Instant expiration = isOverdue(now) ? expiresAt : now;
        yield next(PayinStatus.EXPIRED, depositAddress, expiration, transaction, null);
      }
      case PayinEvent.Reorged reorged -> {
        require(event, PayinStatus.DETECTED, PayinStatus.CONFIRMED, PayinStatus.SETTLED);
        yield status == PayinStatus.SETTLED || isOverdue(now)
            ? hold(HoldReason.REVERTED, transaction.revert())
            : next(PayinStatus.AWAITING_PAYMENT, transaction.revert());
      }
      case PayinEvent.Failed failed -> {
        require(event, PayinStatus.CREATED, PayinStatus.CONFIRMED);
        yield next(PayinStatus.FAILED, transaction);
      }
    };
  }

  private boolean alreadyRecorded(String txHash) {
    return transaction != null && !transaction.reverted() && transaction.txHash().equals(txHash);
  }

  /** The exact expiration time is already late. */
  private boolean isOverdue(Instant now) {
    return !now.isBefore(expiresAt);
  }

  private Payin checkAmount(Transaction received) {
    int difference = received.amount().value().compareTo(amount.value());
    if (difference == 0) {
      return next(PayinStatus.CONFIRMED, received);
    }
    return hold(difference < 0 ? HoldReason.UNDERPAID : HoldReason.OVERPAID, received);
  }

  private void require(PayinEvent event, PayinStatus... expected) {
    if (!List.of(expected).contains(status)) {
      throw new InvalidTransitionException(status, event);
    }
  }

  private Payin next(PayinStatus nextStatus, Transaction nextTransaction) {
    return next(nextStatus, depositAddress, expiresAt, nextTransaction, null);
  }

  private Payin hold(HoldReason reason, Transaction nextTransaction) {
    return next(PayinStatus.ON_HOLD, depositAddress, expiresAt, nextTransaction, reason);
  }

  private Payin next(
      PayinStatus nextStatus,
      String address,
      Instant expiration,
      Transaction nextTransaction,
      HoldReason reason) {
    return new Payin(
        id,
        reference,
        linkToken,
        nextStatus,
        version + 1,
        amount,
        asset,
        network,
        requiredConfirmations,
        expirationMinutes,
        address,
        expiration,
        nextTransaction,
        reason);
  }
}
