package com.tumipay.payin.domain;

import java.time.Duration;
import java.time.Instant;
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
    Transaction transaction) {

  /**
   * Returns the order after the event, with the next version.
   *
   * @throws InvalidTransitionException if the event does not apply to the current status
   */
  public Payin apply(PayinEvent event, Instant now) {
    return switch (event) {
      case PayinEvent.AddressAssigned assigned -> {
        require(PayinStatus.CREATED, event);
        yield next(
            PayinStatus.AWAITING_PAYMENT,
            assigned.address(),
            now.plus(Duration.ofMinutes(expirationMinutes)),
            transaction);
      }
      case PayinEvent.PaymentDetected detected -> {
        require(PayinStatus.AWAITING_PAYMENT, event);
        yield next(
            PayinStatus.DETECTED,
            depositAddress,
            expiresAt,
            new Transaction(
                detected.txHash(),
                detected.block(),
                detected.from(),
                new Amount(detected.amount()),
                0));
      }
      case PayinEvent.ConfirmationsAdded added -> {
        require(PayinStatus.DETECTED, event);
        // Comparing against what is missing avoids an int overflow with huge counts.
        int missing = requiredConfirmations - transaction.confirmations();
        int total = transaction.confirmations() + Math.min(added.count(), missing);
        yield next(
            total == requiredConfirmations ? PayinStatus.CONFIRMED : PayinStatus.DETECTED,
            depositAddress,
            expiresAt,
            transaction.withConfirmations(total));
      }
      case PayinEvent.Settled settled -> {
        require(PayinStatus.CONFIRMED, event);
        yield next(PayinStatus.SETTLED, depositAddress, expiresAt, transaction);
      }
    };
  }

  private void require(PayinStatus expected, PayinEvent event) {
    if (status != expected) {
      throw new InvalidTransitionException(status, event);
    }
  }

  private Payin next(
      PayinStatus nextStatus, String address, Instant expiration, Transaction nextTransaction) {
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
        nextTransaction);
  }
}
