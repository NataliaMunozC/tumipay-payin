package com.tumipay.payin.infrastructure.scheduling;

import com.tumipay.payin.application.ExpirePayins;
import java.util.concurrent.TimeUnit;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "payin.expiration.enabled", matchIfMissing = true)
class ExpirationJob {

  private final ExpirePayins expirePayins;

  ExpirationJob(ExpirePayins expirePayins) {
    this.expirePayins = expirePayins;
  }

  @Scheduled(fixedDelay = 5, timeUnit = TimeUnit.SECONDS)
  void run() {
    expirePayins.expire();
  }
}
