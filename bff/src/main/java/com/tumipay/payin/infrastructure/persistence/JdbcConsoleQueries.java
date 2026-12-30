package com.tumipay.payin.infrastructure.persistence;

import com.tumipay.payin.application.AssetCatalog;
import com.tumipay.payin.application.AssetNetwork;
import com.tumipay.payin.application.ConsoleQueries;
import com.tumipay.payin.application.PayinDetail;
import com.tumipay.payin.application.PayinDetail.StatusChange;
import com.tumipay.payin.application.PayinFilters;
import com.tumipay.payin.application.PayinSummary;
import com.tumipay.payin.domain.Amount;
import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.PayinStatus;
import com.tumipay.payin.domain.Transaction;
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

  private static final String SUMMARY_COLUMNS =
      """
      SELECT p.id, p.client_order_id, p.amount, p.asset, p.network, p.status, p.hold_reason,
             p.created_at,
             CASE WHEN t.reverted THEN 0 ELSE coalesce(t.confirmations, 0) END AS confirmations
      """;

  /** Only the current transaction is joined, so an order never appears twice. */
  private static final String FROM_MERCHANT =
      """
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
    StringBuilder sql = new StringBuilder(SUMMARY_COLUMNS + FROM_MERCHANT);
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
  public Optional<PayinDetail> payin(String merchantId, UUID payinId) {
    // The order first, with its version. If it changes before the other reads, the version is the
    // older one, and whoever compares versions asks again instead of keeping old data.
    return jdbc.sql(
            SUMMARY_COLUMNS
                + ", p.version, p.reference, p.link_token, p.deposit_address, p.expires_at "
                + FROM_MERCHANT
                + "AND p.id = :id")
        .param("merchantId", merchantId)
        .param("id", payinId)
        .query((row, number) -> toOrder(row))
        .optional()
        .map(
            order ->
                new PayinDetail(
                    order.summary(),
                    order.version(),
                    order.reference(),
                    order.linkToken(),
                    order.depositAddress(),
                    order.expiresAt(),
                    history(payinId),
                    transactions(payinId)));
  }

  @Override
  public Optional<Integer> version(String merchantId, UUID payinId) {
    return jdbc.sql("SELECT version FROM payins WHERE id = :id AND merchant_id = :merchantId")
        .param("id", payinId)
        .param("merchantId", merchantId)
        .query(Integer.class)
        .optional();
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

  private List<StatusChange> history(UUID payinId) {
    return jdbc.sql(
            """
            SELECT status, changed_at FROM payin_status_history
            WHERE payin_id = :id
            ORDER BY version
            """)
        .param("id", payinId)
        .query(
            (row, number) ->
                new StatusChange(
                    PayinStatus.valueOf(row.getString("status")), instant(row, "changed_at")))
        .list();
  }

  /** They have no date, so only the current one has a known place: the first. */
  private List<Transaction> transactions(UUID payinId) {
    return jdbc.sql(
            """
            SELECT t.* FROM transactions t
            JOIN payins p ON p.id = t.payin_id
            WHERE t.payin_id = :id
            ORDER BY (t.tx_hash = p.current_tx_hash) DESC, t.block_number, t.tx_hash
            """)
        .param("id", payinId)
        .query(
            (row, number) ->
                new Transaction(
                    row.getString("tx_hash"),
                    row.getLong("block_number"),
                    row.getString("from_address"),
                    new Amount(row.getBigDecimal("amount").toBigIntegerExact()),
                    row.getInt("confirmations"),
                    row.getBoolean("reverted")))
        .list();
  }

  /** Only what the row of the order has: without history or transactions. */
  private PayinDetail toOrder(ResultSet row) throws SQLException {
    return new PayinDetail(
        toSummary(row),
        row.getInt("version"),
        row.getString("reference"),
        row.getString("link_token"),
        row.getString("deposit_address"),
        instant(row, "expires_at"),
        List.of(),
        List.of());
  }

  private static Instant instant(ResultSet row, String column) throws SQLException {
    OffsetDateTime date = row.getObject(column, OffsetDateTime.class);
    return date == null ? null : date.toInstant();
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
        instant(row, "created_at"));
  }
}
