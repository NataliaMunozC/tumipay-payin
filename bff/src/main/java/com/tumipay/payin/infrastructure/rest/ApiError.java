package com.tumipay.payin.infrastructure.rest;

import com.fasterxml.jackson.annotation.JsonProperty;

/** Body of every error response. */
public record ApiError(ErrorCode code, @JsonProperty("trace_id") String traceId) {}
