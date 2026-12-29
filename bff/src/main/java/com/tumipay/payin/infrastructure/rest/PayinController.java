package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinCommand;
import com.tumipay.payin.application.CreateResult;
import com.tumipay.payin.domain.PayinStatus;
import com.tumipay.payin.infrastructure.security.DemoMerchant;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;

/** Creation of orders by the merchant. */
@RestController
class PayinController {

  @JsonNaming(SnakeCaseStrategy.class)
  record CreateRequest(
      String clientOrderId,
      String amount,
      String asset,
      String network,
      String countryCode,
      PayerRequest payer,
      String description,
      Integer expirationMinutes,
      String webhookUrl,
      String sourceWalletAddress) {

    CreatePayinCommand toCommand() {
      return new CreatePayinCommand(
          clientOrderId,
          amount,
          asset,
          network,
          countryCode,
          payer == null ? null : payer.toCommand(),
          description,
          expirationMinutes,
          webhookUrl,
          sourceWalletAddress);
    }
  }

  @JsonNaming(SnakeCaseStrategy.class)
  record PayerRequest(String documentType, String documentNumber, String name, String email) {

    CreatePayinCommand.Payer toCommand() {
      return new CreatePayinCommand.Payer(documentType, documentNumber, name, email);
    }
  }

  @JsonNaming(SnakeCaseStrategy.class)
  record Created(UUID payinId, String paymentUrl, PayinStatus status) {}

  /** The {@code maxLength} of the header in the contract. */
  private static final int MAX_KEY_LENGTH = 255;

  private final CreatePayin createPayin;
  private final String publicBaseUrl;

  PayinController(CreatePayin createPayin, @Value("${payin.public-base-url}") String publicBaseUrl) {
    this.createPayin = createPayin;
    this.publicBaseUrl = publicBaseUrl;
  }

  @PostMapping("/api/payins")
  ResponseEntity<Created> create(
      @AuthenticationPrincipal DemoMerchant merchant,
      @RequestHeader("Idempotency-Key") String idempotencyKey,
      @RequestBody CreateRequest request) {
    // Spring rejects a missing header, but accepts an empty one. A very long key would not fit in
    // the index of its table.
    if (idempotencyKey.isBlank() || idempotencyKey.length() > MAX_KEY_LENGTH) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }
    CreateResult result =
        createPayin.create(merchant.id(), idempotencyKey, request.toCommand());
    return ResponseEntity.status(result.repeated() ? HttpStatus.OK : HttpStatus.CREATED)
        .body(
            new Created(
                result.payinId(),
                publicBaseUrl + "/pay/" + result.linkToken(),
                result.status()));
  }
}
