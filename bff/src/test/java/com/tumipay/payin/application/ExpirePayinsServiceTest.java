package com.tumipay.payin.application;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.tumipay.payin.domain.InvalidTransitionException;
import com.tumipay.payin.domain.PayinEvent;
import com.tumipay.payin.domain.PayinStatus;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ExpirePayinsServiceTest {

  private static final Instant NOW = Instant.parse("2026-12-29T15:00:00Z");
  private static final PayinEvent EXPIRED = new PayinEvent.Expired();

  private final PayinRepository payins = mock(PayinRepository.class);
  private final ApplyPayinEvent applyPayinEvent = mock(ApplyPayinEvent.class);

  @Test
  @DisplayName("[F2 2.1] an order paid in the meantime does not stop the others")
  void continuesAfterARejection() {
    UUID paid = UUID.randomUUID();
    UUID unpaid = UUID.randomUUID();
    when(payins.findOverdue(eq(NOW), anyInt())).thenReturn(List.of(paid, unpaid));
    when(applyPayinEvent.apply(eq(paid), any()))
        .thenThrow(new InvalidTransitionException(PayinStatus.DETECTED, EXPIRED));

    new ExpirePayinsService(payins, applyPayinEvent, Clock.fixed(NOW, ZoneOffset.UTC)).expire();

    verify(applyPayinEvent).apply(unpaid, EXPIRED);
  }
}
