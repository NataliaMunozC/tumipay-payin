package com.tumipay.payin.infrastructure.persistence;

import com.tumipay.payin.application.TransactionRunner;
import java.util.function.Supplier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class SpringTransactionRunner implements TransactionRunner {

  private final TransactionTemplate template;

  SpringTransactionRunner(TransactionTemplate template) {
    this.template = template;
  }

  @Override
  public <T> T run(Supplier<T> work) {
    return template.execute(status -> work.get());
  }
}
