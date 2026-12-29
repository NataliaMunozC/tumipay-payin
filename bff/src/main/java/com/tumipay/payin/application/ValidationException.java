package com.tumipay.payin.application;

import java.util.List;

/** The request has invalid fields. Carries codes only, never the values received. */
public final class ValidationException extends RuntimeException {

  private final transient List<FieldError> fieldErrors;

  public ValidationException(List<FieldError> fieldErrors) {
    super("Invalid fields");
    this.fieldErrors = List.copyOf(fieldErrors);
  }

  public List<FieldError> fieldErrors() {
    return fieldErrors;
  }
}
