package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.DuplicateClientOrderIdException;
import com.tumipay.payin.application.FieldError;
import com.tumipay.payin.application.FieldErrorCode;
import com.tumipay.payin.application.IdempotencyKeyReusedException;
import com.tumipay.payin.application.PayinNotFoundException;
import com.tumipay.payin.application.ValidationException;
import com.tumipay.payin.domain.InvalidTransitionException;
import java.util.List;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.exc.MismatchedInputException;

/** Turns every exception of a controller into an {@link ApiError}. */
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

  private final ApiErrors errors;

  ApiExceptionHandler(ApiErrors errors) {
    this.errors = errors;
  }

  /** Errors that Spring detects by itself (unknown route, wrong method) keep their status. */
  @Override
  protected ResponseEntity<Object> handleExceptionInternal(Exception exception, Object body,
      HttpHeaders headers, HttpStatusCode status, WebRequest request) {
    ErrorCode code = status.is5xxServerError() ? ErrorCode.INTERNAL_ERROR : ErrorCode.VALIDATION_ERROR;
    // The content type is fixed, so that an Accept header without JSON cannot drop the body.
    return ResponseEntity.status(status)
        .headers(headers)
        .contentType(MediaType.APPLICATION_JSON)
        .body(errors.of(code));
  }

  /**
   * A value of the wrong JSON type, such as a number for a string, names its field. Jackson stops at
   * the first one. A body that cannot be read at all has no field to name.
   */
  @Override
  protected ResponseEntity<Object> handleHttpMessageNotReadable(
      HttpMessageNotReadableException exception,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    if (exception.getCause() instanceof MismatchedInputException mismatch
        && !mismatch.getPath().isEmpty()) {
      String field =
          mismatch.getPath().stream()
              .map(JacksonException.Reference::getPropertyName)
              .collect(Collectors.joining("."));
      List<FieldError> invalid = List.of(new FieldError(field, FieldErrorCode.INVALID_FORMAT));
      return ResponseEntity.status(status)
          .contentType(MediaType.APPLICATION_JSON)
          .body(errors.of(ErrorCode.VALIDATION_ERROR, invalid));
    }
    return super.handleHttpMessageNotReadable(exception, headers, status, request);
  }

  @ExceptionHandler(ValidationException.class)
  ResponseEntity<ApiError> invalidFields(ValidationException exception) {
    return respond(
        HttpStatus.BAD_REQUEST,
        errors.of(ErrorCode.VALIDATION_ERROR, exception.fieldErrors()));
  }

  @ExceptionHandler(IdempotencyKeyReusedException.class)
  ResponseEntity<ApiError> keyReused() {
    return respond(HttpStatus.CONFLICT, errors.of(ErrorCode.IDEMPOTENCY_KEY_REUSED));
  }

  @ExceptionHandler(DuplicateClientOrderIdException.class)
  ResponseEntity<ApiError> duplicateClientOrderId() {
    return respond(HttpStatus.CONFLICT, errors.of(ErrorCode.DUPLICATE_CLIENT_ORDER_ID));
  }

  @ExceptionHandler(PayinNotFoundException.class)
  ResponseEntity<ApiError> payinNotFound() {
    return respond(HttpStatus.NOT_FOUND, errors.of(ErrorCode.PAYIN_NOT_FOUND));
  }

  @ExceptionHandler(InvalidTransitionException.class)
  ResponseEntity<ApiError> invalidTransition() {
    return respond(HttpStatus.CONFLICT, errors.of(ErrorCode.INVALID_TRANSITION));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<ApiError> unexpected(Exception exception) {
    // Messages may quote the data of the request, so only types and stack frames are logged.
    log.error("Unhandled error", withoutMessages(exception));
    return respond(HttpStatus.INTERNAL_SERVER_ERROR, errors.of(ErrorCode.INTERNAL_ERROR));
  }

  private static ResponseEntity<ApiError> respond(HttpStatus status, ApiError error) {
    return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(error);
  }

  private static Throwable withoutMessages(Throwable error) {
    Throwable cause = error.getCause() == null ? null : withoutMessages(error.getCause());
    Throwable copy = new Throwable(error.getClass().getName(), cause);
    copy.setStackTrace(error.getStackTrace());
    return copy;
  }
}
