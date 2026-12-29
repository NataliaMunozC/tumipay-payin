package com.tumipay.payin.application;

/**
 * The data to create an order, as received. {@link #validated} returns it ready to use: blank
 * optional fields become null and the expiration has its default.
 */
public record CreatePayinCommand(
    String clientOrderId,
    String amount,
    String asset,
    String network,
    String countryCode,
    Payer payer,
    String description,
    Integer expirationMinutes,
    String webhookUrl,
    String sourceWalletAddress) {

  public record Payer(String documentType, String documentNumber, String name, String email) {}

  /**
   * @throws ValidationException with one error for each invalid field
   */
  public CreatePayinCommand validated(AssetCatalog catalog) {
    return CreatePayinValidator.validate(this, catalog);
  }
}
