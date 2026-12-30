package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.Balance;
import com.tumipay.payin.application.GetBalances;
import com.tumipay.payin.infrastructure.security.DemoMerchant;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;

/** The balances of the merchant of the session. */
@RestController
class BalanceController {

  record BalanceResponse(String asset, String amount, int decimals) {

    static BalanceResponse of(Balance balance) {
      return new BalanceResponse(balance.asset(), balance.amount().toString(), balance.decimals());
    }
  }

  @JsonNaming(SnakeCaseStrategy.class)
  record Balances(List<BalanceResponse> balances, Instant serverTime) {}

  private final GetBalances getBalances;
  private final Clock clock;

  BalanceController(GetBalances getBalances, Clock clock) {
    this.getBalances = getBalances;
    this.clock = clock;
  }

  @GetMapping("/api/balances")
  Balances list(@AuthenticationPrincipal DemoMerchant merchant) {
    return new Balances(
        getBalances.of(merchant.id()).stream().map(BalanceResponse::of).toList(),
        clock.instant());
  }
}
