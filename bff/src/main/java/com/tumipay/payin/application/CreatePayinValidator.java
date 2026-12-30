package com.tumipay.payin.application;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/** The rules of each field of a creation request. One instance collects the errors of one request. */
final class CreatePayinValidator {

  private static final int DEFAULT_EXPIRATION_MINUTES = 30;
  private static final int MIN_EXPIRATION_MINUTES = 5;
  private static final int MAX_EXPIRATION_MINUTES = 1440;
  /** Digits of the {@code numeric(78,0)} column. */
  private static final int MAX_AMOUNT_DIGITS = 78;

  private static final Pattern CLIENT_ORDER_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");
  private static final Pattern POSITIVE_INTEGER = Pattern.compile("[1-9][0-9]*");
  private static final Pattern ZERO_OR_NEGATIVE_INTEGER = Pattern.compile("0+|-[0-9]+");
  private static final Pattern COUNTRY_CODE = Pattern.compile("[A-Z]{2}");
  private static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");
  private static final Pattern EVM_ADDRESS = Pattern.compile("0x[0-9a-fA-F]{40}");

  private static final Set<String> COUNTRIES =
      Locale.getISOCountries(Locale.IsoCountryCode.PART1_ALPHA2);
  private static final Set<String> DOCUMENT_TYPES = Set.of("CC", "CE", "NIT", "PASSPORT");

  private final List<FieldError> errors = new ArrayList<>();

  static CreatePayinCommand validate(CreatePayinCommand command, AssetCatalog catalog) {
    return new CreatePayinValidator().run(command, catalog);
  }

  private CreatePayinCommand run(CreatePayinCommand command, AssetCatalog catalog) {
    CreatePayinCommand.Payer payer =
        command.payer() != null
            ? command.payer()
            : new CreatePayinCommand.Payer(null, null, null, null);
    int expiration =
        command.expirationMinutes() != null
            ? command.expirationMinutes()
            : DEFAULT_EXPIRATION_MINUTES;
    String description = blankToNull(command.description());
    String webhookUrl = blankToNull(command.webhookUrl());
    String wallet = blankToNull(command.sourceWalletAddress());

    checkClientOrderId(command.clientOrderId());
    checkAmount(command.amount());
    checkAssetAndNetwork(command.asset(), command.network(), catalog);
    checkCountry(command.countryCode());
    checkPayer(payer);
    if (expiration < MIN_EXPIRATION_MINUTES || expiration > MAX_EXPIRATION_MINUTES) {
      reject("expiration_minutes", FieldErrorCode.OUT_OF_RANGE);
    }
    if (webhookUrl != null && !isHttpsUrl(webhookUrl)) {
      reject("webhook_url", FieldErrorCode.INVALID_FORMAT);
    }
    if (wallet != null && !EVM_ADDRESS.matcher(wallet).matches()) {
      reject("source_wallet_address", FieldErrorCode.INVALID_FORMAT);
    }

    if (!errors.isEmpty()) {
      throw new ValidationException(errors);
    }
    return new CreatePayinCommand(
        command.clientOrderId(),
        command.amount(),
        command.asset(),
        command.network(),
        command.countryCode(),
        payer,
        description,
        expiration,
        webhookUrl,
        wallet);
  }

  private void checkClientOrderId(String value) {
    if (present("client_order_id", value) && !CLIENT_ORDER_ID.matcher(value).matches()) {
      reject("client_order_id", FieldErrorCode.INVALID_FORMAT);
    }
  }

  /** The pattern is stricter than {@code new BigInteger}, which accepts a leading {@code +}. */
  private void checkAmount(String value) {
    if (!present("amount", value)) {
      return;
    }
    if (ZERO_OR_NEGATIVE_INTEGER.matcher(value).matches()) {
      reject("amount", FieldErrorCode.NOT_POSITIVE);
    } else if (!POSITIVE_INTEGER.matcher(value).matches()) {
      reject("amount", FieldErrorCode.INVALID_FORMAT);
    } else if (value.length() > MAX_AMOUNT_DIGITS) {
      reject("amount", FieldErrorCode.OUT_OF_RANGE);
    }
  }

  private void checkAssetAndNetwork(String asset, String network, AssetCatalog catalog) {
    boolean knownAsset = present("asset", asset) && catalog.supportsAsset(asset);
    if (!knownAsset && !isBlank(asset)) {
      reject("asset", FieldErrorCode.UNSUPPORTED_VALUE);
    }
    if (!present("network", network)) {
      return;
    }
    // Without a valid asset there is no pair to check, only the network on its own.
    boolean supported =
        knownAsset
            ? catalog.find(asset, network).isPresent()
            : catalog.supportsNetwork(network);
    if (!supported) {
      reject("network", FieldErrorCode.UNSUPPORTED_VALUE);
    }
  }

  private void checkCountry(String value) {
    if (!present("country_code", value)) {
      return;
    }
    if (!COUNTRY_CODE.matcher(value).matches()) {
      reject("country_code", FieldErrorCode.INVALID_FORMAT);
    } else if (!COUNTRIES.contains(value)) {
      reject("country_code", FieldErrorCode.UNSUPPORTED_VALUE);
    }
  }

  private void checkPayer(CreatePayinCommand.Payer payer) {
    if (present("payer.document_type", payer.documentType())
        && !DOCUMENT_TYPES.contains(payer.documentType())) {
      reject("payer.document_type", FieldErrorCode.UNSUPPORTED_VALUE);
    }
    present("payer.document_number", payer.documentNumber());
    present("payer.name", payer.name());
    if (present("payer.email", payer.email()) && !EMAIL.matcher(payer.email()).matches()) {
      reject("payer.email", FieldErrorCode.INVALID_FORMAT);
    }
  }

  /** Reports a missing required field. Returns whether there is a value to check. */
  private boolean present(String field, String value) {
    if (isBlank(value)) {
      reject(field, FieldErrorCode.REQUIRED);
      return false;
    }
    return true;
  }

  private void reject(String field, FieldErrorCode code) {
    errors.add(new FieldError(field, code));
  }

  private static boolean isHttpsUrl(String value) {
    try {
      URI uri = new URI(value);
      return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null;
    } catch (URISyntaxException e) {
      return false;
    }
  }

  private static boolean isBlank(String value) {
    return value == null || value.isBlank();
  }

  private static String blankToNull(String value) {
    return isBlank(value) ? null : value;
  }
}
