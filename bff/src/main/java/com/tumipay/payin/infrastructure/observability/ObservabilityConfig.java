package com.tumipay.payin.infrastructure.observability;

import com.tumipay.payin.infrastructure.rest.ApiErrors;
import io.micrometer.common.KeyValue;
import io.micrometer.tracing.Tracer;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.http.server.observation.DefaultServerRequestObservationConvention;
import org.springframework.http.server.observation.ServerRequestObservationContext;
import org.springframework.http.server.observation.ServerRequestObservationConvention;

@Configuration(proxyBeanMethods = false)
class ObservabilityConfig {

  /** By default each span has the real path in {@code http.url}, and it can hold a link token. */
  @Bean
  ServerRequestObservationConvention routeInsteadOfPath() {
    return new DefaultServerRequestObservationConvention() {
      @Override
      protected KeyValue httpUrl(ServerRequestObservationContext context) {
        String route = context.getPathPattern();
        return KeyValue.of("http.url", route != null ? route : RequestLogFilter.UNKNOWN_ROUTE);
      }
    };
  }

  @Bean
  FilterRegistrationBean<RequestLogFilter> requestLogFilter(Tracer tracer, ApiErrors errors) {
    var registration = new FilterRegistrationBean<>(new RequestLogFilter(tracer, errors));
    // Just inside the filter that starts the trace, and before Spring Security.
    registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 2);
    return registration;
  }
}
