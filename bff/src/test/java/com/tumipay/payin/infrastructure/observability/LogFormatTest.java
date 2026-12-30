package com.tumipay.payin.infrastructure.observability;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class LogFormatTest {

  private static final String FORMAT = "logging.structured.format.console";

  private final ApplicationContextRunner application =
      new ApplicationContextRunner().withInitializer(new ConfigDataApplicationContextInitializer());

  @Test
  @DisplayName("[10.5] logs are JSON unless the profile is dev, where a person reads them")
  void onlyDevelopmentLogsAreText() {
    application.run(
        context -> assertThat(context.getEnvironment().getProperty(FORMAT)).isEqualTo("logstash"));
    application
        .withPropertyValues("spring.profiles.active=dev")
        .run(context -> assertThat(context.getEnvironment().getProperty(FORMAT)).isNull());
  }
}
