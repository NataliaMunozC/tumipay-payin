package com.tumipay.payin.application;

import java.math.BigInteger;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Output port: what the console reads. Apart from {@link PayinRepository}, which is for changes. Every
 * method returns only what belongs to the merchant.
 */
public interface ConsoleQueries {

  /** Which orders to read from a position: those created before it or after it. */
  enum Direction {
    OLDER,
    NEWER
  }

  /** A place in the list, which is sorted by date and then by id. */
  record Position(Instant createdAt, UUID id) {}

  /**
   * The orders that match the filters, from the closest to the position to the farthest. The position
   * itself is not included. Without one, it starts at the newest order.
   */
  List<PayinSummary> payins(
      String merchantId, PayinFilters filters, Position start, Direction direction, int limit);

  /** One order with its history, or nothing if the merchant does not have it. */
  Optional<PayinDetail> payin(String merchantId, UUID payinId);

  /** The current version of an order, or nothing if the merchant does not have it. */
  Optional<Integer> version(String merchantId, UUID payinId);

  /** When an order was created, or nothing if the merchant does not have it. */
  Optional<Instant> createdAt(String merchantId, UUID payinId);

  /** Credits minus reversals per asset. An asset without entries is missing. */
  Map<String, BigInteger> balances(String merchantId);
}
