package com.tumipay.payin.infrastructure.security;

import com.tumipay.payin.application.ReferenceGenerator;
import java.security.SecureRandom;
import org.springframework.stereotype.Component;

/** {@code PAY-} and 10 random characters. */
@Component
class RandomReferenceGenerator implements ReferenceGenerator {

  /** Without I, L, O and U, which are easy to misread. */
  private static final String ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

  private final SecureRandom random = new SecureRandom();

  @Override
  public String next() {
    StringBuilder reference = new StringBuilder("PAY-");
    for (int i = 0; i < 10; i++) {
      reference.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
    }
    return reference.toString();
  }
}
