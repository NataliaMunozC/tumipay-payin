package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.GetPaymentView;
import com.tumipay.payin.application.PaymentUpdates;
import com.tumipay.payin.application.PaymentView;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter.SseEventBuilder;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;

/**
 * The open channels of each payment link, in the memory of this instance. Its messages are described
 * in {@code contracts/events.md}.
 */
@Component
class SsePaymentUpdates implements PaymentUpdates {

  @JsonNaming(SnakeCaseStrategy.class)
  record Heartbeat(Instant serverTime) {}

  private final Map<String, Set<SseEmitter>> channels = new ConcurrentHashMap<>();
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
    // Without a limit: Tomcat would close the channel after 30 seconds.
    SseEmitter channel = new SseEmitter(0L);
    channel.onCompletion(() -> release(token, channel));
    channel.onError(error -> release(token, channel));
    // Registered before reading the view, so that a change in between is not lost.
    channels.compute(
        token,
        (key, open) -> {
          Set<SseEmitter> all = open == null ? ConcurrentHashMap.newKeySet() : open;
          all.add(channel);
          return all;
        });
    try {
      PaymentView view = getPaymentView.byToken(token);
      send(token, channel, payment(view));
    } catch (RuntimeException e) {
      release(token, channel);
      throw e;
    }
    return channel;
  }

  @Override
  public void publish(String linkToken, PaymentView view) {
    channels
        .getOrDefault(linkToken, Set.of())
        .forEach(channel -> sendApart(linkToken, channel, payment(view)));
  }

  /** Also how a browser that left is noticed: sending to it fails. */
  @Scheduled(fixedRateString = "${payin.channel.heartbeat}")
  void sendHeartbeats() {
    Heartbeat heartbeat = new Heartbeat(clock.instant());
    channels.forEach(
        (token, open) ->
            open.forEach(
                channel ->
                    sendApart(
                        token,
                        channel,
                        SseEmitter.event()
                            .name("heartbeat")
                            .data(heartbeat, MediaType.APPLICATION_JSON))));
  }

  int openChannels(String token) {
    return channels.getOrDefault(token, Set.of()).size();
  }

  private static SseEventBuilder payment(PaymentView view) {
    return SseEmitter.event()
        .name("payment")
        .id(String.valueOf(view.version()))
        .data(PaymentResponse.of(view), MediaType.APPLICATION_JSON);
  }

  /** In its own thread, so that a slow browser delays nobody. */
  private void sendApart(String token, SseEmitter channel, SseEventBuilder message) {
    Thread.startVirtualThread(() -> send(token, channel, message));
  }

  private void send(String token, SseEmitter channel, SseEventBuilder message) {
    try {
      channel.send(message);
    } catch (IOException | IllegalStateException gone) {
      // The browser left or the channel already ended. Not logged: it is not an error.
      release(token, channel);
    }
  }

  private void release(String token, SseEmitter channel) {
    channels.computeIfPresent(
        token,
        (key, open) -> {
          open.remove(channel);
          return open.isEmpty() ? null : open;
        });
  }
}
