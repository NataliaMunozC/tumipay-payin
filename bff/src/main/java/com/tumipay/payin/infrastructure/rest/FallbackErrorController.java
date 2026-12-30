package com.tumipay.payin.infrastructure.rest;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Replaces the default error page for failures that no controller sees, such as an exception in a
 * filter. The default body would include the request path, which may hold a link token.
 */
@RestController
class FallbackErrorController implements ErrorController {

  private final ApiErrors errors;

  FallbackErrorController(ApiErrors errors) {
    this.errors = errors;
  }

  @RequestMapping("/error")
  ResponseEntity<ApiError> error(HttpServletRequest request) {
    int status = request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE) instanceof Integer value ? value : 500;
    ErrorCode code = status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.VALIDATION_ERROR;
    return ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON).body(errors.of(code));
  }
}
