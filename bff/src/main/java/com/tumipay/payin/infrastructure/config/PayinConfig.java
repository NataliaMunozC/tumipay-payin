package com.tumipay.payin.infrastructure.config;

import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.ApplyPayinEventService;
import com.tumipay.payin.application.AssetCatalog;
import com.tumipay.payin.application.BlockExplorers;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinService;
import com.tumipay.payin.application.ExpirePayins;
import com.tumipay.payin.application.ExpirePayinsService;
import com.tumipay.payin.application.GetPaymentView;
import com.tumipay.payin.application.GetPaymentViewService;
import com.tumipay.payin.application.IdempotencyStore;
import com.tumipay.payin.application.PayinRepository;
import com.tumipay.payin.application.ReferenceGenerator;
import com.tumipay.payin.application.TokenGenerator;
import com.tumipay.payin.application.TransactionRunner;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Builds the use cases, which do not depend on Spring. */
@Configuration
public class PayinConfig {

  @Bean
  Clock clock() {
    return Clock.systemUTC();
  }

  @Bean
  ApplyPayinEvent applyPayinEvent(
      PayinRepository payins, TransactionRunner transactions, Clock clock) {
    return new ApplyPayinEventService(payins, transactions, clock);
  }

  @Bean
  ExpirePayins expirePayins(PayinRepository payins, ApplyPayinEvent applyPayinEvent, Clock clock) {
    return new ExpirePayinsService(payins, applyPayinEvent, clock);
  }

  @Bean
  GetPaymentView getPaymentView(
      PayinRepository payins, AssetCatalog catalog, BlockExplorers explorers, Clock clock) {
    return new GetPaymentViewService(payins, catalog, explorers, clock);
  }

  @Bean
  CreatePayin createPayin(
      AssetCatalog catalog,
      PayinRepository payins,
      IdempotencyStore requests,
      TokenGenerator tokens,
      ReferenceGenerator references,
      TransactionRunner transactions,
      Clock clock) {
    return new CreatePayinService(
        catalog, payins, requests, tokens, references, transactions, clock);
  }
}
