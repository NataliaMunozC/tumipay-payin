package com.tumipay.payin.application;

import static com.tumipay.payin.application.FieldErrorCode.INVALID_FORMAT;
import static com.tumipay.payin.application.FieldErrorCode.NOT_POSITIVE;
import static com.tumipay.payin.application.FieldErrorCode.OUT_OF_RANGE;
import static com.tumipay.payin.application.FieldErrorCode.REQUIRED;
import static com.tumipay.payin.application.FieldErrorCode.UNSUPPORTED_VALUE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

class CreatePayinCommandTest {

  private static final AssetCatalog CATALOG =
      new AssetCatalog(
          List.of(
              new Asset("USDC", List.of(new AssetNetwork("ETHEREUM", 6, 12))),
              new Asset("USDT", List.of(new AssetNetwork("POLYGON", 6, 5)))));

  private static final List<String> REQUIRED_FIELDS =
      List.of(
          "client_order_id",
          "amount",
          "asset",
          "network",
          "country_code",
          "payer.document_type",
          "payer.document_number",
          "payer.name",
          "payer.email");

  private static final List<String> OPTIONAL_FIELDS =
      List.of("description", "expiration_minutes", "webhook_url", "source_wallet_address");

  /** A valid request with every field, keyed by API name. */
  private static Map<String, String> validFields() {
    Map<String, String> fields = new LinkedHashMap<>();
    fields.put("client_order_id", "order-1");
    fields.put("amount", "125500000");
    fields.put("asset", "USDC");
    fields.put("network", "ETHEREUM");
    fields.put("country_code", "CO");
    fields.put("payer.document_type", "CC");
    fields.put("payer.document_number", "123456");
    fields.put("payer.name", "Demo Payer");
    fields.put("payer.email", "payer@example.com");
    fields.put("description", "Demo order");
    fields.put("expiration_minutes", "60");
    fields.put("webhook_url", "https://example.com/hook");
    fields.put("source_wallet_address", "0x" + "aB".repeat(20));
    return fields;
  }

  private static CreatePayinCommand command(Map<String, String> fields) {
    String expiration = fields.get("expiration_minutes");
    return new CreatePayinCommand(
        fields.get("client_order_id"),
        fields.get("amount"),
        fields.get("asset"),
        fields.get("network"),
        fields.get("country_code"),
        new CreatePayinCommand.Payer(
            fields.get("payer.document_type"),
            fields.get("payer.document_number"),
            fields.get("payer.name"),
            fields.get("payer.email")),
        fields.get("description"),
        expiration == null ? null : Integer.valueOf(expiration),
        fields.get("webhook_url"),
        fields.get("source_wallet_address"));
  }

  private static CreatePayinCommand with(String field, String value) {
    Map<String, String> fields = validFields();
    fields.put(field, value);
    return command(fields);
  }

  private static List<FieldError> errorsOf(CreatePayinCommand command) {
    ValidationException exception =
        catchThrowableOfType(ValidationException.class, () -> command.validated(CATALOG));
    return exception == null ? List.of() : exception.fieldErrors();
  }

  @Test
  void acceptsAValidRequestUnchanged() {
    CreatePayinCommand command = command(validFields());

    assertThat(command.validated(CATALOG)).isEqualTo(command);
  }

  static Stream<Arguments> missingRequiredFields() {
    return REQUIRED_FIELDS.stream()
        .flatMap(field -> Stream.of(null, "", "   ").map(value -> Arguments.of(field, value)));
  }

  @ParameterizedTest(name = "{0} = \"{1}\"")
  @MethodSource("missingRequiredFields")
  @DisplayName("[4.1] rejects a missing or blank required field")
  void rejectsMissingRequiredField(String field, String value) {
    assertThat(errorsOf(with(field, value))).containsExactly(new FieldError(field, REQUIRED));
  }

  @Test
  @DisplayName("[4.1] a request without payer reports each payer field")
  void reportsEveryPayerFieldWithoutPayer() {
    CreatePayinCommand command =
        new CreatePayinCommand(
            "order-1", "1", "USDC", "ETHEREUM", "CO", null, null, null, null, null);

    assertThat(errorsOf(command))
        .extracting(FieldError::field)
        .containsExactly(
            "payer.document_type", "payer.document_number", "payer.name", "payer.email");
  }

  @ParameterizedTest
  @ValueSource(strings = {"omitted", "blank"})
  @DisplayName("[4.2] accepts omitted or blank optional fields and leaves them empty")
  void acceptsMissingOptionalFields(String variant) {
    Map<String, String> fields = validFields();
    OPTIONAL_FIELDS.forEach(fields::remove);
    if (variant.equals("blank")) {
      fields.put("description", " ");
      fields.put("webhook_url", "");
      fields.put("source_wallet_address", "");
    }

    CreatePayinCommand valid = command(fields).validated(CATALOG);

    assertThat(valid.description()).isNull();
    assertThat(valid.webhookUrl()).isNull();
    assertThat(valid.sourceWalletAddress()).isNull();
  }

  @Test
  @DisplayName("[4.6] uses 30 minutes when there is no expiration")
  void defaultsTheExpiration() {
    assertThat(with("expiration_minutes", null).validated(CATALOG).expirationMinutes())
        .isEqualTo(30);
  }

  static Stream<Arguments> invalidValues() {
    return Stream.of(
        // [3.3] amounts
        Arguments.of("amount", "0", NOT_POSITIVE),
        Arguments.of("amount", "-5", NOT_POSITIVE),
        Arguments.of("amount", "+5", INVALID_FORMAT),
        Arguments.of("amount", "1e6", INVALID_FORMAT),
        Arguments.of("amount", "1,5", INVALID_FORMAT),
        Arguments.of("amount", " 5", INVALID_FORMAT),
        Arguments.of("amount", "007", INVALID_FORMAT),
        // [3.2] a minor-unit string never has a decimal point
        Arguments.of("amount", "1.10", INVALID_FORMAT),
        Arguments.of("amount", "1".repeat(79), OUT_OF_RANGE),
        // [4.3] email
        Arguments.of("payer.email", "payer", INVALID_FORMAT),
        Arguments.of("payer.email", "payer@example", INVALID_FORMAT),
        Arguments.of("payer.email", "pa yer@example.com", INVALID_FORMAT),
        Arguments.of("payer.email", "a@b@example.com", INVALID_FORMAT),
        // [4.4] country
        Arguments.of("country_code", "ZZ", UNSUPPORTED_VALUE),
        Arguments.of("country_code", "co", INVALID_FORMAT),
        Arguments.of("country_code", "COL", INVALID_FORMAT),
        // [4.5] expiration
        Arguments.of("expiration_minutes", "4", OUT_OF_RANGE),
        Arguments.of("expiration_minutes", "1441", OUT_OF_RANGE),
        // [4.7] webhook
        Arguments.of("webhook_url", "http://example.com/hook", INVALID_FORMAT),
        Arguments.of("webhook_url", "https://", INVALID_FORMAT),
        Arguments.of("webhook_url", "https:///hook", INVALID_FORMAT),
        Arguments.of("webhook_url", "example.com/hook", INVALID_FORMAT),
        Arguments.of("webhook_url", "https://exa mple.com", INVALID_FORMAT),
        // [4.8] wallet
        Arguments.of("source_wallet_address", "0x" + "a".repeat(39), INVALID_FORMAT),
        Arguments.of("source_wallet_address", "0x" + "a".repeat(41), INVALID_FORMAT),
        Arguments.of("source_wallet_address", "a".repeat(40), INVALID_FORMAT),
        Arguments.of("source_wallet_address", "0x" + "g".repeat(40), INVALID_FORMAT),
        // [4.10] document type
        Arguments.of("payer.document_type", "DNI", UNSUPPORTED_VALUE),
        // [4.11] client order id
        Arguments.of("client_order_id", "a".repeat(65), INVALID_FORMAT),
        Arguments.of("client_order_id", "order 1", INVALID_FORMAT),
        Arguments.of("client_order_id", "order/1", INVALID_FORMAT),
        Arguments.of("client_order_id", "órden-1", INVALID_FORMAT),
        // [2.1] catalog
        Arguments.of("asset", "DAI", UNSUPPORTED_VALUE),
        Arguments.of("network", "STELLAR", UNSUPPORTED_VALUE),
        Arguments.of("network", "POLYGON", UNSUPPORTED_VALUE));
  }

  @ParameterizedTest(name = "{0} = \"{1}\" -> {2}")
  @MethodSource("invalidValues")
  @DisplayName("[5.2] rejects an invalid value with its code")
  void rejectsInvalidValue(String field, String value, FieldErrorCode code) {
    assertThat(errorsOf(with(field, value))).containsExactly(new FieldError(field, code));
  }

  static Stream<Arguments> limitValues() {
    return Stream.of(
        Arguments.of("amount", "1"),
        Arguments.of("amount", "9".repeat(78)),
        Arguments.of("expiration_minutes", "5"),
        Arguments.of("expiration_minutes", "1440"),
        Arguments.of("client_order_id", "a"),
        Arguments.of("client_order_id", "Az0_-".repeat(12) + "abcd"),
        Arguments.of("payer.document_type", "CE"),
        Arguments.of("payer.document_type", "NIT"),
        Arguments.of("payer.document_type", "PASSPORT"));
  }

  @ParameterizedTest(name = "{0} = \"{1}\"")
  @MethodSource("limitValues")
  @DisplayName("[4.5] [4.10] [4.11] accepts the limits of each rule")
  void acceptsLimits(String field, String value) {
    assertThat(errorsOf(with(field, value))).isEmpty();
  }

  @Test
  @DisplayName("[5.3] reports every invalid field at once with its code")
  void reportsEveryInvalidField() {
    Map<String, String> fields = validFields();
    fields.put("client_order_id", null);
    fields.put("amount", "0");
    fields.put("country_code", "ZZ");
    fields.put("payer.email", "payer");
    fields.put("expiration_minutes", "4");

    assertThat(errorsOf(command(fields)))
        .containsExactly(
            new FieldError("client_order_id", REQUIRED),
            new FieldError("amount", NOT_POSITIVE),
            new FieldError("country_code", UNSUPPORTED_VALUE),
            new FieldError("payer.email", INVALID_FORMAT),
            new FieldError("expiration_minutes", OUT_OF_RANGE));
  }
}
