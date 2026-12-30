package com.tumipay.payin.infrastructure.persistence;

import com.tumipay.payin.application.Ledger;
import com.tumipay.payin.domain.LedgerMovement;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcLedger implements Ledger {

  private final JdbcClient jdbc;

  JdbcLedger(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @Override
  public void record(UUID payinId, LedgerMovement movement, Instant at) {
    // The merchant, the asset and the network come from the order itself.
    jdbc.sql(
            """
            INSERT INTO ledger_entries (
              payin_id, merchant_id, asset, network, type, amount, created_at)
            SELECT id, merchant_id, asset, network, :type, :amount, :at
            FROM payins
            WHERE id = :payinId
            """)
        .param("type", movement.type().name())
        .param("amount", new BigDecimal(movement.amount().value()))
        .param("at", at.atOffset(ZoneOffset.UTC))
        .param("payinId", payinId)
        .update();
  }
}
