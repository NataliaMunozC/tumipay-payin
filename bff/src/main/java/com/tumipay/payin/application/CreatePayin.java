package com.tumipay.payin.application;

/** Input port: creates one order per idempotency key. */
public interface CreatePayin {

  /**
   * @throws ValidationException with one error for each invalid field
   * @throws IdempotencyKeyReusedException if the key was used with other data
   * @throws DuplicateClientOrderIdException if the merchant already has that client order id
   */
  CreateResult create(String merchantId, String idempotencyKey, CreatePayinCommand command);
}
