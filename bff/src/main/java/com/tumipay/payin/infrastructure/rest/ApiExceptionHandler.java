package com.tumipay.payin.infrastructure.rest;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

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

  @ExceptionHandler(Exception.class)
  ResponseEntity<ApiError> unexpected(Exception exception) {
    // Messages may quote the data of the request, so only types and stack frames are logged.
    log.error("Unhandled error", withoutMessages(exception));
    return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
        .contentType(MediaType.APPLICATION_JSON)
        .body(errors.of(ErrorCode.INTERNAL_ERROR));
  }

  private static Throwable withoutMessages(Throwable error) {
    Throwable cause = error.getCause() == null ? null : withoutMessages(error.getCause());
    Throwable copy = new Throwable(error.getClass().getName(), cause);
    copy.setStackTrace(error.getStackTrace());
    return copy;
  }
}
