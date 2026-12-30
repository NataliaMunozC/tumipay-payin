package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.FieldError;
import com.tumipay.payin.application.FieldErrorCode;
import com.tumipay.payin.application.ValidationException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;

/**
 * Writes to the log the errors that nobody handled in the browser. Anyone can call it, so it only
 * accepts values that cannot hold a link token, personal data or a second line of the log.
 */
@RestController
class ClientErrorController {

  /** As in {@code ClientError} of the contract. */
  @JsonNaming(SnakeCaseStrategy.class)
  record ClientError(String name, String code, String traceId, String route) {}

  private static final Logger log = LoggerFactory.getLogger(ClientErrorController.class);

  private static final Pattern NAME = Pattern.compile("[A-Za-z]{1,64}");
  private static final Pattern CODE = Pattern.compile("-?[0-9]{1,6}|[A-Z][A-Z_]{0,63}");
  private static final Pattern TRACE_ID = Pattern.compile("[0-9a-f]{32}");

  /** As in {@code ClientRoute} of the contract. */
  private static final Set<String> ROUTES =
      Set.of(
          "UNKNOWN",
          "/login",
          "/pay/:token",
          "/payins",
          "/payins/new",
          "/payins/:id",
          "/exceptions",
          "/balances");

  @PostMapping("/api/client-errors")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void report(@RequestBody ClientError error) {
    validate(error);
    log.atWarn()
        .addKeyValue("error_name", error.name())
        .addKeyValue("error_code", error.code())
        .addKeyValue("error_trace_id", error.traceId())
        .addKeyValue("page_route", error.route())
        .log(
            "client error name={} code={} trace_id={} route={}",
            error.name(),
            error.code(),
            error.traceId(),
            error.route());
  }

  private static void validate(ClientError error) {
    List<FieldError> invalid = new ArrayList<>();
    if (error.name() == null || error.name().isEmpty()) {
      invalid.add(new FieldError("name", FieldErrorCode.REQUIRED));
    } else {
      checkFormat(invalid, "name", error.name(), NAME);
    }
    checkFormat(invalid, "code", error.code(), CODE);
    checkFormat(invalid, "trace_id", error.traceId(), TRACE_ID);
    if (error.route() == null || error.route().isEmpty()) {
      invalid.add(new FieldError("route", FieldErrorCode.REQUIRED));
    } else if (!ROUTES.contains(error.route())) {
      invalid.add(new FieldError("route", FieldErrorCode.UNSUPPORTED_VALUE));
    }
    if (!invalid.isEmpty()) {
      throw new ValidationException(invalid);
    }
  }

  private static void checkFormat(
      List<FieldError> invalid, String field, String value, Pattern format) {
    if (value != null && !format.matcher(value).matches()) {
      invalid.add(new FieldError(field, FieldErrorCode.INVALID_FORMAT));
    }
  }
}
