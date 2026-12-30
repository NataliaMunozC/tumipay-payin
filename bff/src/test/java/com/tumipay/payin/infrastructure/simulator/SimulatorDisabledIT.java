package com.tumipay.payin.infrastructure.simulator;

import static org.assertj.core.api.Assertions.assertThat;

import com.tumipay.payin.TestcontainersConfiguration;
import com.tumipay.payin.application.PaymentUpdates;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class SimulatorDisabledIT {

  @Autowired
  @Qualifier("requestMappingHandlerMapping")
  RequestMappingHandlerMapping routes;

  @Autowired ApplicationContext context;

  @Test
  @DisplayName("[F2 10.6] no view is remembered: updates go straight to the channel")
  void remembersNoViews() {
    assertThat(context.getBeansOfType(RecentUpdates.class)).isEmpty();
    assertThat(context.getBeansOfType(PaymentUpdates.class)).hasSize(1);
  }

  @Test
  @DisplayName("[9.2] the simulator route does not exist")
  void registersNoSimulatorRoute() {
    String registered = routes.getHandlerMethods().keySet().toString();

    // The other routes prove that the list is the real one.
    assertThat(registered).contains("/api/payins").doesNotContain("/api/simulator");
  }
}
