package com.tumipay.payin.infrastructure.config;

import com.tumipay.payin.application.ApplyPayinEvent;
import com.tumipay.payin.application.ApplyPayinEventService;
import com.tumipay.payin.application.AssetCatalog;
import com.tumipay.payin.application.BlockExplorers;
import com.tumipay.payin.application.ConsoleQueries;
import com.tumipay.payin.application.CreatePayin;
import com.tumipay.payin.application.CreatePayinService;
import com.tumipay.payin.application.ExpirePayins;
import com.tumipay.payin.application.ExpirePayinsService;
import com.tumipay.payin.application.GetBalances;
import com.tumipay.payin.application.GetBalancesService;
import com.tumipay.payin.application.GetPayinDetail;
import com.tumipay.payin.application.GetPayinDetailService;
import com.tumipay.payin.application.GetPaymentView;
import com.tumipay.payin.application.GetPaymentViewService;
import com.tumipay.payin.application.IdempotencyStore;
import com.tumipay.payin.application.Ledger;
import com.tumipay.payin.application.ListPayins;
import com.tumipay.payin.application.ListPayinsService;
import com.tumipay.payin.application.PayinChanges;
import com.tumipay.payin.application.PayinRepository;
import com.tumipay.payin.application.PaymentUpdates;
import com.tumipay.payin.application.PaymentUris;
import com.tumipay.payin.application.PaymentViews;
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
      PayinRepository payins,
      Ledger ledger,
      TransactionRunner transactions,
      PaymentViews views,
      PaymentUpdates updates,
      PayinChanges changes,
      Clock clock) {
    return new ApplyPayinEventService(payins, ledger, transactions, views, updates, changes, clock);
  }

  @Bean
  ExpirePayins expirePayins(PayinRepository payins, ApplyPayinEvent applyPayinEvent, Clock clock) {
    return new ExpirePayinsService(payins, applyPayinEvent, clock);
  }

  @Bean
  PaymentViews paymentViews(
      AssetCatalog catalog, BlockExplorers explorers, PaymentUris uris, Clock clock) {
    return new PaymentViews(catalog, explorers, uris, clock);
  }

  @Bean
  GetPaymentView getPaymentView(PayinRepository payins, PaymentViews views) {
    return new GetPaymentViewService(payins, views);
  }

  @Bean
  ListPayins listPayins(ConsoleQueries queries, AssetCatalog catalog) {
    return new ListPayinsService(queries, catalog);
  }

  @Bean
  GetPayinDetail getPayinDetail(ConsoleQueries queries) {
    return new GetPayinDetailService(queries);
  }

  @Bean
  GetBalances getBalances(ConsoleQueries queries, AssetCatalog catalog) {
    return new GetBalancesService(queries, catalog);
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
