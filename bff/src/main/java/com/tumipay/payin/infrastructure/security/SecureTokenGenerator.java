package com.tumipay.payin.infrastructure.security;

import com.tumipay.payin.application.TokenGenerator;
import java.security.SecureRandom;
import java.util.Base64;
import org.springframework.stereotype.Component;

/** 32 random bytes as base64url, which needs no escaping in a URL. */
@Component
class SecureTokenGenerator implements TokenGenerator {

  private final SecureRandom random = new SecureRandom();

  @Override
  public String next() {
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }
}
