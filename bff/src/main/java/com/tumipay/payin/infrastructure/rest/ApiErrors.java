package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.FieldError;
import io.micrometer.tracing.Span;
import io.micrometer.tracing.Tracer;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** The only place that builds error bodies, for controllers and security filters alike. */
@Component
public class ApiErrors {

  private final Tracer tracer;
  private final ObjectMapper json;

  ApiErrors(Tracer tracer, ObjectMapper json) {
    this.tracer = tracer;
    this.json = json;
  }

  public ApiError of(ErrorCode code) {
    return of(code, List.of());
  }

  public ApiError of(ErrorCode code, List<FieldError> fieldErrors) {
    return new ApiError(code, traceId(), fieldErrors);
  }

  public void write(HttpServletResponse response, int status, ErrorCode code) throws IOException {
    response.setStatus(status);
    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
    json.writeValue(response.getOutputStream(), of(code));
  }

  private String traceId() {
    Span span = tracer.currentSpan();
    // A request rejected before tracing starts has no span, and still needs an id.
    return span != null ? span.context().traceId() : UUID.randomUUID().toString().replace("-", "");
  }
}
