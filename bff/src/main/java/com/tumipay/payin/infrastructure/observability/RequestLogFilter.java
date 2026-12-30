package com.tumipay.payin.infrastructure.observability;

import com.tumipay.payin.infrastructure.rest.ApiErrors;
import com.tumipay.payin.infrastructure.rest.ErrorCode;
import io.micrometer.tracing.Span;
import io.micrometer.tracing.Tracer;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/**
 * Writes one line per request, with its route template and never its real path. A real-time channel
 * is written when it opens.
 */
class RequestLogFilter extends OncePerRequestFilter {

  /** For requests that reached no route, such as the ones that Spring Security rejects. */
  static final String UNKNOWN_ROUTE = "UNKNOWN";

  private static final Logger log = LoggerFactory.getLogger(RequestLogFilter.class);

  private final Tracer tracer;
  private final ApiErrors errors;

  RequestLogFilter(Tracer tracer, ApiErrors errors) {
    this.tracer = tracer;
    this.errors = errors;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    try {
      chain.doFilter(request, response);
    } catch (IOException | ServletException | RuntimeException failure) {
      // Tomcat and the span would record its message, which may quote the data of the request.
      log.error("Unhandled error in a filter", SafeErrors.withoutMessages(failure));
      if (response.isCommitted()) {
        // Part of the answer was sent: only closing the connection tells that it is incomplete.
        throw new ServletException("The response was interrupted");
      }
      response.resetBuffer();
      errors.write(
          response, HttpServletResponse.SC_INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL_ERROR);
    } finally {
      Object matched = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
      String route = matched != null ? matched.toString() : UNKNOWN_ROUTE;
      Span span = tracer.currentSpan();
      String traceId = span != null ? span.context().traceId() : "none";
      // The message is for the text format of development; the fields, for JSON.
      log.atInfo()
          .addKeyValue("method", request.getMethod())
          .addKeyValue("route", route)
          .addKeyValue("status", response.getStatus())
          .addKeyValue("trace_id", traceId)
          .log(
              "request method={} route={} status={} trace_id={}",
              request.getMethod(),
              route,
              response.getStatus(),
              traceId);
    }
  }
}
