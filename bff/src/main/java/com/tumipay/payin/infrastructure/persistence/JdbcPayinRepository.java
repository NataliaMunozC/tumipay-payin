package com.tumipay.payin.infrastructure.persistence;

import com.tumipay.payin.application.AssetCatalog;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.application.DuplicateClientOrderIdException;
import com.tumipay.payin.application.NewPayin;
import com.tumipay.payin.application.PayinRepository;
import com.tumipay.payin.domain.Amount;
import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinStatus;
import com.tumipay.payin.domain.Transaction;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcPayinRepository implements PayinRepository {

  private static final String SELECT_PAYIN =
      """
      SELECT p.*, t.tx_hash, t.block_number, t.from_address,
             t.amount AS tx_amount, t.confirmations, t.reverted
      FROM payins p
      LEFT JOIN transactions t ON t.payin_id = p.id AND t.tx_hash = p.current_tx_hash
      """;

  private final JdbcClient jdbc;
  private final AssetCatalog catalog;
  private final Clock clock;

  JdbcPayinRepository(JdbcClient jdbc, AssetCatalog catalog, Clock clock) {
    this.jdbc = jdbc;
    this.catalog = catalog;
    this.clock = clock;
  }

  @Override
  public Payin insert(NewPayin payin) {
    CreatePayinCommand order = payin.order();
    OffsetDateTime createdAt = payin.createdAt().atOffset(ZoneOffset.UTC);
    // ON CONFLICT names the only constraint a merchant can break; any other one still fails.
    UUID id =
        jdbc.sql(
                """
                INSERT INTO payins (
                  merchant_id, client_order_id, reference, link_token, status, version, amount,
                  asset, network, country_code, payer_document_type, payer_document_number,
                  payer_name, payer_email, description, expiration_minutes, webhook_url,
                  source_wallet_address, created_at)
                VALUES (
                  :merchantId, :clientOrderId, :reference, :linkToken, :status, 1, :amount,
                  :asset, :network, :countryCode, :documentType, :documentNumber,
                  :name, :email, :description, :expirationMinutes, :webhookUrl,
                  :wallet, :createdAt)
                ON CONFLICT (merchant_id, client_order_id) DO NOTHING
                RETURNING id
                """)
            .param("merchantId", payin.merchantId())
            .param("clientOrderId", order.clientOrderId())
            .param("reference", payin.reference())
            .param("linkToken", payin.linkToken())
            .param("status", PayinStatus.CREATED.name())
            .param("amount", new BigDecimal(order.amount()))
            .param("asset", order.asset())
            .param("network", order.network())
            .param("countryCode", order.countryCode())
            .param("documentType", order.payer().documentType())
            .param("documentNumber", order.payer().documentNumber())
            .param("name", order.payer().name())
            .param("email", order.payer().email())
            .param("description", order.description())
            .param("expirationMinutes", order.expirationMinutes())
            .param("webhookUrl", order.webhookUrl())
            .param("wallet", order.sourceWalletAddress())
            .param("createdAt", createdAt)
            .query(UUID.class)
            .optional()
            .orElseThrow(DuplicateClientOrderIdException::new);

    jdbc.sql(
            "INSERT INTO payin_status_history (payin_id, version, status, changed_at)"
                + " VALUES (:id, 1, :status, :changedAt)")
        .param("id", id)
        .param("status", PayinStatus.CREATED.name())
        .param("changedAt", createdAt)
        .update();

    return new Payin(
        id,
        payin.reference(),
        payin.linkToken(),
        PayinStatus.CREATED,
        1,
        new Amount(new BigInteger(order.amount())),
        order.asset(),
        order.network(),
        requiredConfirmations(order.asset(), order.network()),
        order.expirationMinutes(),
        null,
        null,
        null,
        null);
  }

  @Override
  public Optional<Payin> findByToken(String token) {
    return jdbc.sql(SELECT_PAYIN + "WHERE p.link_token = :token")
        .param("token", token)
        .query((row, number) -> toPayin(row))
        .optional();
  }

  @Override
  public Optional<Payin> findForUpdate(UUID id) {
    // Lock first, read after. In one statement, a transaction that waited for the lock would see
    // the new order with the old transaction row, and overwrite its confirmations.
    jdbc.sql("SELECT id FROM payins WHERE id = :id FOR UPDATE")
        .param("id", id)
        .query(UUID.class)
        .optional();
    return jdbc.sql(SELECT_PAYIN + "WHERE p.id = :id")
        .param("id", id)
        .query((row, number) -> toPayin(row))
        .optional();
  }

  @Override
  public List<UUID> findOverdue(Instant now, int limit) {
    // The same limit as the domain: the exact expiration time is already overdue.
    return jdbc.sql(
            """
            SELECT id FROM payins
            WHERE status = :status AND expires_at <= :now
            ORDER BY expires_at
            LIMIT :limit
            """)
        .param("status", PayinStatus.AWAITING_PAYMENT.name())
        .param("now", now.atOffset(ZoneOffset.UTC))
        .param("limit", limit)
        .query(UUID.class)
        .list();
  }

  @Override
  public void save(Payin payin) {
    // Before the update, while the latest entry still tells the previous status.
    jdbc.sql(
            """
            INSERT INTO payin_status_history (payin_id, version, status, changed_at)
            SELECT :id, :version, :status, :changedAt
            WHERE :status <> (SELECT status FROM payin_status_history
                              WHERE payin_id = :id ORDER BY version DESC LIMIT 1)
            """)
        .param("id", payin.id())
        .param("version", payin.version())
        .param("status", payin.status().name())
        .param("changedAt", clock.instant().atOffset(ZoneOffset.UTC))
        .update();

    Instant expiresAt = payin.expiresAt();
    HoldReason holdReason = payin.holdReason();
    Transaction transaction = payin.transaction();
    jdbc.sql(
            """
            UPDATE payins
            SET status = :status, version = :version, deposit_address = :address,
                expires_at = :expiresAt, hold_reason = :holdReason, current_tx_hash = :txHash
            WHERE id = :id
            """)
        .param("status", payin.status().name())
        .param("version", payin.version())
        .param("address", payin.depositAddress())
        .param("expiresAt", expiresAt == null ? null : expiresAt.atOffset(ZoneOffset.UTC))
        .param("holdReason", holdReason == null ? null : holdReason.name())
        .param("txHash", transaction == null ? null : transaction.txHash())
        .param("id", payin.id())
        .update();

    if (transaction == null) {
      return;
    }
    // The sender and the amount belong to the hash. The rest changes if a reorg moves the transfer.
    jdbc.sql(
            """
            INSERT INTO transactions (
              payin_id, tx_hash, block_number, from_address, amount, confirmations, reverted)
            VALUES (:id, :hash, :block, :from, :amount, :confirmations, :reverted)
            ON CONFLICT (payin_id, tx_hash) DO UPDATE
            SET block_number = EXCLUDED.block_number, confirmations = EXCLUDED.confirmations,
                reverted = EXCLUDED.reverted
            """)
        .param("id", payin.id())
        .param("hash", transaction.txHash())
        .param("block", transaction.block())
        .param("from", transaction.from())
        .param("amount", new BigDecimal(transaction.amount().value()))
        .param("confirmations", transaction.confirmations())
        .param("reverted", transaction.reverted())
        .update();
  }

  private Payin toPayin(ResultSet row) throws SQLException {
    String asset = row.getString("asset");
    String network = row.getString("network");
    String txHash = row.getString("tx_hash");
    Transaction transaction =
        txHash == null
            ? null
            : new Transaction(
                txHash,
                row.getLong("block_number"),
                row.getString("from_address"),
                amount(row, "tx_amount"),
                row.getInt("confirmations"),
                row.getBoolean("reverted"));
    OffsetDateTime expiresAt = row.getObject("expires_at", OffsetDateTime.class);
    String holdReason = row.getString("hold_reason");
    Instant expiration = expiresAt == null ? null : expiresAt.toInstant();

    return new Payin(
        row.getObject("id", UUID.class),
        row.getString("reference"),
        row.getString("link_token"),
        PayinStatus.valueOf(row.getString("status")),
        row.getInt("version"),
        amount(row, "amount"),
        asset,
        network,
        requiredConfirmations(asset, network),
        row.getInt("expiration_minutes"),
        row.getString("deposit_address"),
        expiration,
        transaction,
        holdReason == null ? null : HoldReason.valueOf(holdReason));
  }

  private static Amount amount(ResultSet row, String column) throws SQLException {
    return new Amount(row.getBigDecimal(column).toBigIntegerExact());
  }

  /** Not stored with the order: it belongs to the catalog. */
  private int requiredConfirmations(String asset, String network) {
    return catalog.find(asset, network).orElseThrow().requiredConfirmations();
  }
}
