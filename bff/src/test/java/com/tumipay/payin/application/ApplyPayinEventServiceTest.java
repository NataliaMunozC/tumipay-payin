package com.tumipay.payin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.tumipay.payin.domain.Amount;
import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinEvent;
import com.tumipay.payin.domain.PayinStatus;
import java.math.BigInteger;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ApplyPayinEventServiceTest {

  private static final Instant NOW = Instant.parse("2026-12-29T15:00:00Z");
  private static final PayinEvent DETECT =
      new PayinEvent.PaymentDetected("0xhash", 100L, "0xpayer", BigInteger.TEN);

  private final PayinRepository payins = mock(PayinRepository.class);
  private final TransactionRunner transactions =
      new TransactionRunner() {
        @Override
        public <T> T run(Supplier<T> work) {
          return work.get();
        }
      };
  private final ApplyPayinEventService service =
      new ApplyPayinEventService(payins, transactions, Clock.fixed(NOW, ZoneOffset.UTC));

  private Payin stored(Payin payin) {
    when(payins.findForUpdate(payin.id())).thenReturn(Optional.of(payin));
    return payin;
  }

  private static Payin awaitingPayment() {
    return new Payin(
            UUID.randomUUID(),
            "PAY-0000000000",
            "token",
            PayinStatus.CREATED,
            1,
            new Amount(BigInteger.TEN),
            "USDC",
            "POLYGON",
            5,
            30,
            null,
            null,
            null,
            null)
        .apply(new PayinEvent.AddressAssigned("0xdeposit"), NOW);
  }

  @Test
  @DisplayName("stores a changed order")
  void storesAChangedOrder() {
    Payin changed = service.apply(stored(awaitingPayment()).id(), DETECT);

    assertThat(changed.status()).isEqualTo(PayinStatus.DETECTED);
    verify(payins).save(changed);
  }

  @Test
  @DisplayName("[F2 4.1] does not store an order that the event did not change")
  void doesNotStoreAnUnchangedOrder() {
    Payin detected = stored(awaitingPayment().apply(DETECT, NOW));

    assertThat(service.apply(detected.id(), DETECT)).isSameAs(detected);
    verify(payins, never()).save(any());
  }
}
