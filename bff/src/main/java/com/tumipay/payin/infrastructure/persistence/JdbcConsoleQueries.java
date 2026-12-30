package com.tumipay.payin.infrastructure.persistence;

import com.tumipay.payin.application.AssetCatalog;
import com.tumipay.payin.application.AssetNetwork;
import com.tumipay.payin.application.ConsoleQueries;
import com.tumipay.payin.application.PayinFilters;
import com.tumipay.payin.application.PayinSummary;
import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.PayinStatus;
import java.math.BigInteger;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcConsoleQueries implements ConsoleQueries {

  /** Only the current transaction is joined, so an order never appears twice. */
  private static final String SELECT_SUMMARY =
      """
      SELECT p.id, p.client_order_id, p.amount, p.asset, p.network, p.status, p.hold_reason,
             p.created_at,
             CASE WHEN t.reverted THEN 0 ELSE coalesce(t.confirmations, 0) END AS confirmations
      FROM payins p
      LEFT JOIN transactions t ON t.payin_id = p.id AND t.tx_hash = p.current_tx_hash
      WHERE p.merchant_id = :merchantId
      """;

  private final JdbcClient jdbc;
  private final AssetCatalog catalog;

  JdbcConsoleQueries(JdbcClient jdbc, AssetCatalog catalog) {
    this.jdbc = jdbc;
    this.catalog = catalog;
  }

  @Override
  public List<PayinSummary> payins(
      String merchantId, PayinFilters filters, Position start, Direction direction, int limit) {
    if (filters.search() != null && filters.search().indexOf('\0') >= 0) {
      // PostgreSQL does not accept this character, so no order can have it.
      return List.of();
    }
    StringBuilder sql = new StringBuilder(SELECT_SUMMARY);
    Map<String, Object> params = new HashMap<>();
    params.put("merchantId", merchantId);
    params.put("limit", limit);

    if (filters.status() != null) {
      sql.append("AND p.status = :status ");
      params.put("status", filters.status().name());
    }
    if (filters.asset() != null) {
      sql.append("AND p.asset = :asset ");
      params.put("asset", filters.asset());
    }
    if (filters.network() != null) {
      sql.append("AND p.network = :network ");
      params.put("network", filters.network());
    }
    if (filters.createdFrom() != null) {
      sql.append("AND p.created_at >= :createdFrom ");
      params.put("createdFrom", filters.createdFrom().atOffset(ZoneOffset.UTC));
    }
    if (filters.createdTo() != null) {
      sql.append("AND p.created_at < :createdTo ");
      params.put("createdTo", filters.createdTo().atOffset(ZoneOffset.UTC));
    }
    if (filters.search() != null) {
      // The id is compared as text: converting the search to uuid would fail with any other text.
      sql.append(
          """
          AND (p.id::text = lower(:search)
               OR p.client_order_id = :search
               OR p.reference = :search
               OR EXISTS (SELECT 1 FROM transactions s
                          WHERE s.payin_id = p.id AND lower(s.tx_hash) = lower(:search)))
          """);
      params.put("search", filters.search());
    }
    boolean older = direction == Direction.OLDER;
    if (start != null) {
      sql.append("AND (p.created_at, p.id) ")
          .append(older ? "<" : ">")
          .append(" (:startDate, :startId) ");
      params.put("startDate", start.createdAt().atOffset(ZoneOffset.UTC));
      params.put("startId", start.id());
    }
    sql.append(older ? "ORDER BY p.created_at DESC, p.id DESC " : "ORDER BY p.created_at, p.id ")
        .append("LIMIT :limit");
    return jdbc.sql(sql.toString())
        .params(params)
        .query((row, number) -> toSummary(row))
        .list();
  }

  @Override
  public Optional<Instant> createdAt(String merchantId, UUID payinId) {
    return jdbc.sql("SELECT created_at FROM payins WHERE id = :id AND merchant_id = :merchantId")
        .param("id", payinId)
        .param("merchantId", merchantId)
        .query((row, number) -> row.getObject(1, OffsetDateTime.class).toInstant())
        .optional();
  }

  @Override
  public Map<String, BigInteger> balances(String merchantId) {
    Map<String, BigInteger> balances = new HashMap<>();
    jdbc.sql(
            """
            SELECT asset, sum(CASE type WHEN 'CREDIT' THEN amount ELSE -amount END) AS balance
            FROM ledger_entries
            WHERE merchant_id = :merchantId
            GROUP BY asset
            """)
        .param("merchantId", merchantId)
        .query(
            row -> {
              balances.put(
                  row.getString("asset"), row.getBigDecimal("balance").toBigIntegerExact());
            });
    return balances;
  }

  private PayinSummary toSummary(ResultSet row) throws SQLException {
    String asset = row.getString("asset");
    String network = row.getString("network");
    AssetNetwork option = catalog.find(asset, network).orElseThrow();
    String holdReason = row.getString("hold_reason");
    return new PayinSummary(
        row.getObject("id", UUID.class),
        row.getString("client_order_id"),
        row.getBigDecimal("amount").toBigIntegerExact(),
        option.decimals(),
        asset,
        network,
        PayinStatus.valueOf(row.getString("status")),
        holdReason == null ? null : HoldReason.valueOf(holdReason),
        row.getInt("confirmations"),
        option.requiredConfirmations(),
        row.getObject("created_at", OffsetDateTime.class).toInstant());
  }
}
