package com.tumipay.payin.infrastructure.persistence;

import com.tumipay.payin.application.ConsoleQueries;
import java.math.BigInteger;
import java.util.HashMap;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcConsoleQueries implements ConsoleQueries {

  private final JdbcClient jdbc;

  JdbcConsoleQueries(JdbcClient jdbc) {
    this.jdbc = jdbc;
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
}
