package com.tumipay.payin.infrastructure.simulator;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;

/**
 * Lets scripts call the simulator without a session or an XSRF token. Only in the {@code dev}
 * profile: elsewhere neither the exemption nor the route exists.
 */
@Configuration(proxyBeanMethods = false)
@Profile("dev")
class SimulatorSecurityConfig {

  @Bean
  @Order(1) // Before the chain of the API, which takes every other request.
  SecurityFilterChain simulatorSecurity(HttpSecurity http) throws Exception {
    return http
        .securityMatcher("/api/simulator/payins/{payin_id}/events")
        .authorizeHttpRequests(routes -> routes.anyRequest().permitAll())
        .csrf(AbstractHttpConfigurer::disable)
        .sessionManagement(sessions ->
            sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .headers(headers -> headers
            .referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.NO_REFERRER)))
        .build();
  }
}
