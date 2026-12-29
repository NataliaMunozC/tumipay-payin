package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.GetPaymentView;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** The public view of an order, for whoever has its payment link. */
@RestController
class PaymentController {

  private final GetPaymentView getPaymentView;
  private final SsePaymentUpdates updates;

  PaymentController(GetPaymentView getPaymentView, SsePaymentUpdates updates) {
    this.getPaymentView = getPaymentView;
    this.updates = updates;
  }

  @GetMapping("/api/pay/{token}")
  PaymentResponse view(@PathVariable String token) {
    return PaymentResponse.of(getPaymentView.byToken(token));
  }

  @GetMapping(path = "/api/pay/{token}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  SseEmitter events(@PathVariable String token) {
    return updates.open(token);
  }
}
