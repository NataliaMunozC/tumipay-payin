package com.tumipay.payin.application;

import com.tumipay.payin.domain.PayinStatus;
import com.tumipay.payin.domain.Transaction;
import java.time.Instant;
import java.util.List;

/**
 * Everything that its merchant sees of an order. It has neither the payer nor the description, which
 * is free text and could hold personal data.
 *
 * @param history every state of the order, the oldest first
 * @param transactions the current one first, and then the others
 */
public record PayinDetail(
    PayinSummary summary,
    int version,
    String reference,
    String linkToken,
    String depositAddress,
    Instant expiresAt,
    List<StatusChange> history,
    List<Transaction> transactions) {

  public record StatusChange(PayinStatus status, Instant changedAt) {}
}
