package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.GetPaymentView;
import com.tumipay.payin.application.PaymentUpdates;
import com.tumipay.payin.application.PaymentView;
import java.time.Clock;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter.SseEventBuilder;

/** The channels of the payment page, by link. Their messages are in {@code contracts/events.md}. */
@Component
class SsePaymentUpdates implements PaymentUpdates {

  private final OpenChannels<String> channels = new OpenChannels<>();
  private final GetPaymentView getPaymentView;
  private final Clock clock;

  SsePaymentUpdates(GetPaymentView getPaymentView, Clock clock) {
    this.getPaymentView = getPaymentView;
    this.clock = clock;
  }

  /**
   * Opens a channel, with the current view as its first message.
   *
   * @throws com.tumipay.payin.application.PayinNotFoundException if no order has that link token
   */
  SseEmitter open(String token) {
    return channels.open(token, () -> payment(getPaymentView.byToken(token)));
  }

  @Override
  public void publish(String linkToken, PaymentView view) {
    channels.publish(linkToken, () -> payment(view));
  }

  @Scheduled(fixedRateString = "${payin.channel.heartbeat}")
  void sendHeartbeats() {
    channels.sendHeartbeats(clock.instant());
  }

  int openChannels(String token) {
    return channels.count(token);
  }

  private static SseEventBuilder payment(PaymentView view) {
    return SseEmitter.event()
        .name("payment")
        .id(String.valueOf(view.version()))
        .data(PaymentResponse.of(view), MediaType.APPLICATION_JSON);
  }
}
