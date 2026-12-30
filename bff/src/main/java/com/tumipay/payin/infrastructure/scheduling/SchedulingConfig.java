package com.tumipay.payin.infrastructure.scheduling;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Always on. Each job has its own property to turn it off. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
class SchedulingConfig {}
