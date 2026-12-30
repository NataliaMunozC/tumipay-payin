package com.tumipay.payin.infrastructure.rest;

import com.tumipay.payin.application.GetPayinDetail;
import com.tumipay.payin.application.PayinChanges;
import java.time.Clock;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter.SseEventBuilder;

/** The channels of the console, by order. Their messages are in {@code contracts/events.md}. */
@Component
class SsePayinChanges implements PayinChanges {

  record Change(int version) {}

  private final OpenChannels<UUID> channels = new OpenChannels<>();
  private final GetPayinDetail getPayinDetail;
  private final Clock clock;

  SsePayinChanges(GetPayinDetail getPayinDetail, Clock clock) {
    this.getPayinDetail = getPayinDetail;
    this.clock = clock;
  }

  /**
   * Opens a channel, with the current version as its first message.
   *
   * @throws com.tumipay.payin.application.PayinNotFoundException if the merchant does not have that
   *     order
   */
  SseEmitter open(String merchantId, UUID payinId) {
    return channels.open(payinId, () -> change(getPayinDetail.versionOf(merchantId, payinId)));
  }

  @Override
  public void publish(UUID payinId, int version) {
    channels.publish(payinId, () -> change(version));
  }

  @Scheduled(fixedRateString = "${payin.channel.heartbeat}")
  void sendHeartbeats() {
    channels.sendHeartbeats(clock.instant());
  }

  int openChannels(UUID payinId) {
    return channels.count(payinId);
  }

  private static SseEventBuilder change(int version) {
    return SseEmitter.event()
        .name("change")
        .id(String.valueOf(version))
        .data(new Change(version), MediaType.APPLICATION_JSON);
  }
}
