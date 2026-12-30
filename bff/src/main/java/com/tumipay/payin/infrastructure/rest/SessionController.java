package com.tumipay.payin.infrastructure.rest;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.tumipay.payin.infrastructure.security.DemoMerchant;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Simulated login of the demo merchant: there is no password. */
@RestController
@RequestMapping("/api/session")
class SessionController {

  record Merchant(@JsonProperty("merchant_name") String merchantName) {}

  private final SecurityContextRepository contexts;

  SessionController(SecurityContextRepository contexts) {
    this.contexts = contexts;
  }

  @GetMapping
  Merchant current(@AuthenticationPrincipal DemoMerchant merchant) {
    return new Merchant(merchant.displayName());
  }

  @PostMapping
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void login(HttpServletRequest request, HttpServletResponse response) {
    // A new id at login, so that a session id planted beforehand is useless.
    if (request.getSession(false) == null) {
      request.getSession(true);
    } else {
      request.changeSessionId();
    }
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(
        UsernamePasswordAuthenticationToken.authenticated(DemoMerchant.INSTANCE, null, List.of()));
    SecurityContextHolder.setContext(context);
    contexts.saveContext(context, request, response);
  }

  @DeleteMapping
  @ResponseStatus(HttpStatus.NO_CONTENT)
  void logout(HttpServletRequest request) {
    HttpSession session = request.getSession(false);
    if (session != null) {
      session.invalidate();
    }
    SecurityContextHolder.clearContext();
  }
}
