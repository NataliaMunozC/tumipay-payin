package com.tumipay.payin.infrastructure.rest;

import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.springframework.http.MediaType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter.SseEventBuilder;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;

/**
 * The open channels of each order, in the memory of this instance. Shared by the payment page and
 * the console, each with its own key and messages.
 */
final class OpenChannels<K> {

  @JsonNaming(SnakeCaseStrategy.class)
  record Heartbeat(Instant serverTime) {}

  private final Map<K, Set<SseEmitter>> channels = new ConcurrentHashMap<>();

  /**
   * Opens a channel.
   *
   * @param first reads the current state, as the first message. If it fails, there is no channel
   */
  SseEmitter open(K key, Supplier<SseEventBuilder> first) {
    // Without a limit: Tomcat would close the channel after 30 seconds.
    SseEmitter channel = new SseEmitter(0L);
    channel.onCompletion(() -> release(key, channel));
    channel.onError(error -> release(key, channel));
    // Registered before reading the state, so that a change in between is not lost.
    channels.compute(
        key,
        (same, open) -> {
          Set<SseEmitter> all = open == null ? ConcurrentHashMap.newKeySet() : open;
          all.add(channel);
          return all;
        });
    try {
      send(key, channel, first.get());
    } catch (RuntimeException e) {
      release(key, channel);
      throw e;
    }
    return channel;
  }

  /** Sends to every channel of the key. The message is built once for each of them. */
  void publish(K key, Supplier<SseEventBuilder> message) {
    channels
        .getOrDefault(key, Set.of())
        .forEach(channel -> sendApart(key, channel, message.get()));
  }

  /** Also how a browser that left is noticed: sending to it fails. */
  void sendHeartbeats(Instant now) {
    Heartbeat heartbeat = new Heartbeat(now);
    channels
        .keySet()
        .forEach(
            key ->
                publish(
                    key,
                    () ->
                        SseEmitter.event()
                            .name("heartbeat")
                            .data(heartbeat, MediaType.APPLICATION_JSON)));
  }

  int count(K key) {
    return channels.getOrDefault(key, Set.of()).size();
  }

  /** In its own thread, so that a slow browser delays nobody. */
  private void sendApart(K key, SseEmitter channel, SseEventBuilder message) {
    Thread.startVirtualThread(() -> send(key, channel, message));
  }

  private void send(K key, SseEmitter channel, SseEventBuilder message) {
    try {
      channel.send(message);
    } catch (IOException | IllegalStateException gone) {
      // The browser left or the channel already ended. Not logged: it is not an error.
      release(key, channel);
    }
  }

  private void release(K key, SseEmitter channel) {
    channels.computeIfPresent(
        key,
        (same, open) -> {
          open.remove(channel);
          return open.isEmpty() ? null : open;
        });
  }
}
