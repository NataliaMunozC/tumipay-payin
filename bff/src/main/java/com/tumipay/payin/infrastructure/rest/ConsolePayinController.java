package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.BlockExplorers;
import com.tumipay.payin.application.GetPayinDetail;
import com.tumipay.payin.application.ListPayins;
import com.tumipay.payin.application.PayinPage;
import com.tumipay.payin.application.PayinSummary;
import com.tumipay.payin.domain.HoldReason;
import com.tumipay.payin.domain.PayinStatus;
import com.tumipay.payin.infrastructure.security.DemoMerchant;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;

/** The orders of the merchant of the session, to read them. */
@RestController
class ConsolePayinController {

  /** Built field by field, so that a new field of the order is never published by accident. */
  @JsonNaming(SnakeCaseStrategy.class)
  record Summary(
      UUID payinId,
      String clientOrderId,
      String amount,
      int decimals,
      String asset,
      String network,
      PayinStatus status,
      HoldReason holdReason,
      int confirmations,
      int requiredConfirmations,
      Instant createdAt) {

    static Summary of(PayinSummary payin) {
      return new Summary(
          payin.payinId(),
          payin.clientOrderId(),
          payin.amount().toString(),
          payin.decimals(),
          payin.asset(),
          payin.network(),
          payin.status(),
          payin.holdReason(),
          payin.confirmations(),
          payin.requiredConfirmations(),
          payin.createdAt());
    }
  }

  @JsonNaming(SnakeCaseStrategy.class)
  record Page(List<Summary> items, UUID nextAfter, UUID previousBefore, Instant serverTime) {}

  private final ListPayins listPayins;
  private final GetPayinDetail getPayinDetail;
  private final BlockExplorers explorers;
  private final String publicBaseUrl;
  private final Clock clock;

  ConsolePayinController(
      ListPayins listPayins,
      GetPayinDetail getPayinDetail,
      BlockExplorers explorers,
      @Value("${payin.public-base-url}") String publicBaseUrl,
      Clock clock) {
    this.listPayins = listPayins;
    this.getPayinDetail = getPayinDetail;
    this.explorers = explorers;
    this.publicBaseUrl = publicBaseUrl;
    this.clock = clock;
  }

  /** The id is read as text: Spring would answer 400 to a malformed UUID, and it is a 404. */
  @GetMapping("/api/payins/{payinId}")
  PayinDetailResponse detail(
      @AuthenticationPrincipal DemoMerchant merchant, @PathVariable String payinId) {
    return PayinDetailResponse.of(
        getPayinDetail.of(merchant.id(), payinId), publicBaseUrl, explorers);
  }

  /** The values are read as text, so that an invalid one names its field in the error. */
  @GetMapping("/api/payins")
  Page list(
      @AuthenticationPrincipal DemoMerchant merchant,
      @RequestParam(required = false) String status,
      @RequestParam(required = false) String asset,
      @RequestParam(required = false) String network,
      @RequestParam(name = "created_from", required = false) String createdFrom,
      @RequestParam(name = "created_to", required = false) String createdTo,
      @RequestParam(name = "q", required = false) String search,
      @RequestParam(required = false) String after,
      @RequestParam(required = false) String before) {
    PayinPage page =
        listPayins.list(
            merchant.id(),
            new ListPayins.Query(
                status, asset, network, createdFrom, createdTo, search, after, before));
    return new Page(
        page.items().stream().map(Summary::of).toList(),
        page.nextAfter(),
        page.previousBefore(),
        clock.instant());
  }
}
