package com.tumipay.payin.infrastructure.rest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.tumipay.payin.application.GetPayinDetail;
import com.tumipay.payin.application.PayinNotFoundException;
import java.time.Clock;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SsePayinChangesTest {

  private static final UUID ID = UUID.fromString("01890a5d-ac96-774b-bcce-b302099a8057");

  private final GetPayinDetail payins = mock(GetPayinDetail.class);
  private final SsePayinChanges changes = new SsePayinChanges(payins, Clock.systemUTC());

  @Test
  @DisplayName("[F3 6.1] registers before reading the version, and forgets an unknown order")
  void registersBeforeReading() {
    AtomicInteger openWhileReading = new AtomicInteger();
    when(payins.versionOf("merchant-1", ID))
        .thenAnswer(
            call -> {
              openWhileReading.set(changes.openChannels(ID));
              throw new PayinNotFoundException();
            });

    assertThatThrownBy(() -> changes.open("merchant-1", ID))
        .isInstanceOf(PayinNotFoundException.class);

    // A change stored while the version is being read is therefore not lost.
    assertThat(openWhileReading).hasValue(1);
    assertThat(changes.openChannels(ID)).isZero();
  }
}
