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
}
