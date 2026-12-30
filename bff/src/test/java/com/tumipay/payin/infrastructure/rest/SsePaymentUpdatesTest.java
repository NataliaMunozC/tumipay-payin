package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.tumipay.payin.application.GetPaymentView;
import com.tumipay.payin.application.PayinNotFoundException;
import java.time.Clock;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SsePaymentUpdatesTest {

  private final GetPaymentView views = mock(GetPaymentView.class);
  private final SsePaymentUpdates updates = new SsePaymentUpdates(views, Clock.systemUTC());

  @Test
  @DisplayName("[F2 5.3] [F2 5.4] registers before reading, and forgets an unknown link")
  void registersBeforeReading() {
    AtomicInteger openWhileReading = new AtomicInteger();
    when(views.byToken("token"))
        .thenAnswer(
            call -> {
              openWhileReading.set(updates.openChannels("token"));
              throw new PayinNotFoundException();
            });

    assertThatThrownBy(() -> updates.open("token")).isInstanceOf(PayinNotFoundException.class);

    // A change stored while the view is being read is therefore not lost.
    assertThat(openWhileReading).hasValue(1);
    assertThat(updates.openChannels("token")).isZero();
  }
}
