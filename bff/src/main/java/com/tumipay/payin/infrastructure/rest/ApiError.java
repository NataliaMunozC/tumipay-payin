package com.tumipay.payin.infrastructure.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.tumipay.payin.application.FieldError;
import java.util.List;

/** Body of every error response. {@code field_errors} is sent only when a field is invalid. */
public record ApiError(
    ErrorCode code,
    @JsonProperty("trace_id") String traceId,
    @JsonProperty("field_errors") @JsonInclude(JsonInclude.Include.NON_EMPTY)
        List<FieldError> fieldErrors) {}
