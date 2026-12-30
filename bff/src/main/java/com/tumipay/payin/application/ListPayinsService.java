package com.tumipay.payin.application;

import com.tumipay.payin.application.ConsoleQueries.Direction;
import com.tumipay.payin.application.ConsoleQueries.Position;
import com.tumipay.payin.domain.PayinStatus;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * Pages go by position and not by number: each one starts next to an order, so the orders created
 * meanwhile do not move the rest.
 */
public final class ListPayinsService implements ListPayins {

  private static final int PAGE_SIZE = 20;
  /** Far beyond any order, and within what the database can store. */
  private static final int MAX_YEAR = 10_000;

  private final ConsoleQueries queries;
  private final AssetCatalog catalog;

  public ListPayinsService(ConsoleQueries queries, AssetCatalog catalog) {
    this.queries = queries;
    this.catalog = catalog;
  }

  @Override
  public PayinPage list(String merchantId, Query query) {
    List<FieldError> errors = new ArrayList<>();
    PayinFilters filters = filters(query, errors);
    if (query.after() != null && query.before() != null) {
      errors.add(new FieldError("after", FieldErrorCode.INVALID_FORMAT));
      errors.add(new FieldError("before", FieldErrorCode.INVALID_FORMAT));
    }
    failIfAny(errors);

    Direction direction = query.before() == null ? Direction.OLDER : Direction.NEWER;
    Position start =
        query.before() == null
            ? position(merchantId, "after", query.after(), errors)
            : position(merchantId, "before", query.before(), errors);
    failIfAny(errors);
    return page(merchantId, filters, start, direction);
  }

  private PayinPage page(
      String merchantId, PayinFilters filters, Position start, Direction direction) {
    // One more than a page, to know whether there is another in this direction.
    List<PayinSummary> found =
        queries.payins(merchantId, filters, start, direction, PAGE_SIZE + 1);
    boolean more = found.size() > PAGE_SIZE;
    List<PayinSummary> items = more ? found.subList(0, PAGE_SIZE) : found;
    if (items.isEmpty()) {
      return new PayinPage(List.of(), null, null);
    }

    if (direction == Direction.OLDER) {
      UUID first = items.getFirst().payinId();
      UUID last = items.getLast().payinId();
      boolean newer =
          start != null && exists(merchantId, filters, items.getFirst(), Direction.NEWER);
      return new PayinPage(items, more ? last : null, newer ? first : null);
    }
    // Read from the position upwards: the list shows them the other way around.
    items = items.reversed();
    boolean older = exists(merchantId, filters, items.getLast(), Direction.OLDER);
    return new PayinPage(
        items,
        older ? items.getLast().payinId() : null,
        more ? items.getFirst().payinId() : null);
  }

  private boolean exists(
      String merchantId, PayinFilters filters, PayinSummary order, Direction direction) {
    Position position = new Position(order.createdAt(), order.payinId());
    return !queries.payins(merchantId, filters, position, direction, 1).isEmpty();
  }

  /** Looked up without the filters: the order may have changed its state since the other page. */
  private Position position(
      String merchantId, String field, String value, List<FieldError> errors) {
    if (value == null) {
      return null;
    }
    try {
      UUID id = UUID.fromString(value);
      Instant createdAt = queries.createdAt(merchantId, id).orElse(null);
      if (createdAt != null) {
        return new Position(createdAt, id);
      }
      errors.add(new FieldError(field, FieldErrorCode.UNSUPPORTED_VALUE));
    } catch (IllegalArgumentException malformed) {
      errors.add(new FieldError(field, FieldErrorCode.INVALID_FORMAT));
    }
    return null;
  }

  private PayinFilters filters(Query query, List<FieldError> errors) {
    if (query.asset() != null && !catalog.supportsAsset(query.asset())) {
      errors.add(new FieldError("asset", FieldErrorCode.UNSUPPORTED_VALUE));
    }
    if (query.network() != null && !catalog.supportsNetwork(query.network())) {
      errors.add(new FieldError("network", FieldErrorCode.UNSUPPORTED_VALUE));
    }
    String search = query.search();
    return new PayinFilters(
        status(query.status(), errors),
        query.asset(),
        query.network(),
        instant("created_from", query.createdFrom(), errors),
        instant("created_to", query.createdTo(), errors),
        search == null || search.isBlank() ? null : search);
  }

  private static PayinStatus status(String value, List<FieldError> errors) {
    if (value == null) {
      return null;
    }
    return Arrays.stream(PayinStatus.values())
        .filter(status -> status.name().equals(value))
        .findFirst()
        .orElseGet(
            () -> {
              errors.add(new FieldError("status", FieldErrorCode.UNSUPPORTED_VALUE));
              return null;
            });
  }

  private static Instant instant(String field, String value, List<FieldError> errors) {
    if (value == null) {
      return null;
    }
    try {
      OffsetDateTime date = OffsetDateTime.parse(value);
      if (date.getYear() >= 0 && date.getYear() <= MAX_YEAR) {
        return date.toInstant();
      }
    } catch (DateTimeParseException malformed) {
      // Reported below.
    }
    errors.add(new FieldError(field, FieldErrorCode.INVALID_FORMAT));
    return null;
  }

  private static void failIfAny(List<FieldError> errors) {
    if (!errors.isEmpty()) {
      throw new ValidationException(errors);
    }
  }
}
