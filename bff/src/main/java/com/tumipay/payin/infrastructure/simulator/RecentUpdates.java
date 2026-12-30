package com.tumipay.payin.infrastructure.simulator;

import com.tumipay.payin.application.PaymentUpdates;
import com.tumipay.payin.application.PaymentView;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Stands between the use cases and the real channel, and remembers the last two views of each order
 * so that the simulator can send them again. Only in the {@code dev} profile.
 */
@Component
@Primary
@Profile("dev")
class RecentUpdates implements PaymentUpdates {

  private record LastTwo(PaymentView last, PaymentView previous) {}

  private final Map<String, LastTwo> recent = new ConcurrentHashMap<>();
  private final PaymentUpdates channel;

  RecentUpdates(@Qualifier("ssePaymentUpdates") PaymentUpdates channel) {
    this.channel = channel;
  }

  @Override
  public void publish(String linkToken, PaymentView view) {
    recent.merge(
        linkToken, new LastTwo(view, null), (before, now) -> new LastTwo(view, before.last()));
    channel.publish(linkToken, view);
  }

  /** Sends the last view again. Returns false if there is none. */
  boolean repeatLast(String linkToken) {
    return repeat(linkToken, find(linkToken).map(LastTwo::last));
  }

  /** Sends the view before the last one again. Returns false if there is none. */
  boolean repeatPrevious(String linkToken) {
    return repeat(linkToken, find(linkToken).map(LastTwo::previous));
  }

  private Optional<LastTwo> find(String linkToken) {
    return Optional.ofNullable(recent.get(linkToken));
  }

  /** Straight to the channel: a repeat is not a new update. */
  private boolean repeat(String linkToken, Optional<PaymentView> view) {
    view.ifPresent(found -> channel.publish(linkToken, found));
    return view.isPresent();
  }
}
