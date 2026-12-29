package com.tumipay.payin.infrastructure.persistence;

import com.tumipay.payin.application.IdempotencyStore;
import com.tumipay.payin.application.StoredRequest;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The primary key of {@code idempotency_keys} is what guarantees one order per key. */
@Repository
class JdbcIdempotencyStore implements IdempotencyStore {

  private final JdbcClient jdbc;

  JdbcIdempotencyStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @Override
  public Optional<StoredRequest> claim(String merchantId, String key, String requestHash) {
    int claimed =
        jdbc.sql(
                "INSERT INTO idempotency_keys (merchant_id, key, request_hash)"
                    + " VALUES (:merchantId, :key, :requestHash) ON CONFLICT DO NOTHING")
            .param("merchantId", merchantId)
            .param("key", key)
            .param("requestHash", requestHash)
            .update();
    if (claimed == 1) {
      return Optional.empty();
    }
    // A new statement, so it sees the row committed by the transaction the insert waited for.
    return Optional.of(
        jdbc.sql(
                "SELECT request_hash, payin_id FROM idempotency_keys"
                    + " WHERE merchant_id = :merchantId AND key = :key")
            .param("merchantId", merchantId)
            .param("key", key)
            .query(
                (row, number) ->
                    new StoredRequest(
                        row.getString("request_hash"), row.getObject("payin_id", UUID.class)))
            .single());
  }

  @Override
  public void complete(String merchantId, String key, UUID payinId) {
    jdbc.sql(
            "UPDATE idempotency_keys SET payin_id = :payinId"
                + " WHERE merchant_id = :merchantId AND key = :key")
        .param("payinId", payinId)
        .param("merchantId", merchantId)
        .param("key", key)
        .update();
  }
}
