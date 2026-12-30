package com.tumipay.payin.application;

import com.tumipay.payin.domain.Payin;
import java.time.Clock;
import java.util.Optional;

/**
 * Creates one order per idempotency key. The key is claimed and the order stored in one
 * transaction: if the order cannot be stored, the key is released too.
 */
public final class CreatePayinService implements CreatePayin {

  private final AssetCatalog catalog;
  private final PayinRepository payins;
  private final IdempotencyStore requests;
  private final TokenGenerator tokens;
  private final ReferenceGenerator references;
  private final TransactionRunner transactions;
  private final Clock clock;

  public CreatePayinService(
      AssetCatalog catalog,
      PayinRepository payins,
      IdempotencyStore requests,
      TokenGenerator tokens,
      ReferenceGenerator references,
      TransactionRunner transactions,
      Clock clock) {
    this.catalog = catalog;
    this.payins = payins;
    this.requests = requests;
    this.tokens = tokens;
    this.references = references;
    this.transactions = transactions;
    this.clock = clock;
  }

  @Override
  public CreateResult create(String merchantId, String idempotencyKey, CreatePayinCommand command) {
    CreatePayinCommand order = command.validated(catalog);
    String requestHash = RequestHash.of(order);

    return transactions.run(
        () -> {
          Optional<StoredRequest> earlier = requests.claim(merchantId, idempotencyKey, requestHash);
          return earlier.isPresent()
              ? repeated(earlier.get(), requestHash)
              : store(merchantId, idempotencyKey, order);
        });
  }

  private CreateResult repeated(StoredRequest earlier, String requestHash) {
    if (!earlier.requestHash().equals(requestHash)) {
      throw new IdempotencyKeyReusedException();
    }
    Payin original = payins.findForUpdate(earlier.payinId()).orElseThrow();
    return new CreateResult(original.id(), original.linkToken(), original.status(), true);
  }

  private CreateResult store(String merchantId, String idempotencyKey, CreatePayinCommand order) {
    Payin payin =
        payins.insert(
            new NewPayin(merchantId, references.next(), tokens.next(), order, clock.instant()));
    requests.complete(merchantId, idempotencyKey, payin.id());
    return new CreateResult(payin.id(), payin.linkToken(), payin.status(), false);
  }
}
