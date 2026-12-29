package com.tumipay.payin.application;

/** An invalid field, named as in the API request. Nested names use a dot. */
public record FieldError(String field, FieldErrorCode code) {}
