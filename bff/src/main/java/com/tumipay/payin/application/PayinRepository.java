package com.tumipay.payin.application;

import com.tumipay.payin.domain.Payin;
import java.util.Optional;
import java.util.UUID;

/** Output port: where orders are stored. */
public interface PayinRepository {

  /**
   * Stores a new order as {@code CREATED}, version 1, with its history entry.
   *
   * @throws DuplicateClientOrderIdException if the merchant already has that client order id
   */
  Payin insert(NewPayin payin);

  /** Loads the order of a payment link, without locking it. */
  Optional<Payin> findByToken(String token);

  /** Loads an order and locks it until the current transaction ends. */
  Optional<Payin> findForUpdate(UUID id);

  /**
   * Stores a changed order and its transaction, with a history entry if the status changed. The
   * order must have been loaded with {@link #findForUpdate} in the same transaction.
   */
  void save(Payin payin);
}
