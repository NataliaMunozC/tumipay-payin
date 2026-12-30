package com.tumipay.payin.infrastructure.security;

import com.tumipay.payin.infrastructure.rest.ApiErrors;
import com.tumipay.payin.infrastructure.rest.ErrorCode;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;

@Configuration(proxyBeanMethods = false)
class SecurityConfig {

  @Bean
  SecurityContextRepository securityContextRepository() {
    return new HttpSessionSecurityContextRepository();
  }

  @Bean
  SecurityFilterChain apiSecurity(HttpSecurity http, SecurityContextRepository contexts, ApiErrors errors)
      throws Exception {
    return http
        .authorizeHttpRequests(routes -> routes
            // The internal forward to /error must not turn a failure into a 401.
            .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
            .requestMatchers(HttpMethod.POST, "/api/session").permitAll()
            // The payment page reports its errors too, and it has no session.
            .requestMatchers(HttpMethod.POST, "/api/client-errors").permitAll()
            // The link token is the only credential, and it only reads.
            .requestMatchers(HttpMethod.GET, "/api/pay/{token}", "/api/pay/{token}/events")
            .permitAll()
            .anyRequest().authenticated())
        .csrf(csrf -> csrf.spa())
        // The path of a payment link holds its token, which must not travel to other sites.
        .headers(headers -> headers
            .referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.NO_REFERRER)))
        .securityContext(context -> context.securityContextRepository(contexts))
        // Saving the rejected request would create a session for every anonymous visitor.
        .requestCache(AbstractHttpConfigurer::disable)
        .formLogin(AbstractHttpConfigurer::disable)
        .httpBasic(AbstractHttpConfigurer::disable)
        .logout(AbstractHttpConfigurer::disable)
        .exceptionHandling(handling -> handling
            .authenticationEntryPoint((request, response, exception) -> errors.write(response,
                HttpServletResponse.SC_UNAUTHORIZED, ErrorCode.UNAUTHENTICATED))
            // There are no roles, so only the XSRF check denies access.
            .accessDeniedHandler((request, response, exception) -> errors.write(response,
                HttpServletResponse.SC_FORBIDDEN, ErrorCode.CSRF_INVALID)))
        .build();
  }
}
