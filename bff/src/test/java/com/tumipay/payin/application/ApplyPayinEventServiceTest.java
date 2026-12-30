package com.tumipay.payin.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.tumipay.payin.domain.Amount;
import com.tumipay.payin.domain.LedgerMovement;
import com.tumipay.payin.domain.Payin;
import com.tumipay.payin.domain.PayinEvent;
import com.tumipay.payin.domain.PayinStatus;
import java.math.BigInteger;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class ApplyPayinEventServiceTest {

  private static final Instant NOW = Instant.parse("2026-12-29T15:00:00Z");
  private static final PayinEvent DETECT =
      new PayinEvent.PaymentDetected("0xhash", 100L, "0xpayer", BigInteger.TEN);

  private final PayinRepository payins = mock(PayinRepository.class);
  private final Ledger ledger = mock(Ledger.class);
  private final PaymentUpdates updates = mock(PaymentUpdates.class);
  private final PayinChanges changes = mock(PayinChanges.class);

  /** Fails after the work, as a database that rejects the commit. */
  private boolean commitFails;

  private final TransactionRunner transactions =
      new TransactionRunner() {
        @Override
        public <T> T run(Supplier<T> work) {
          T result = work.get();
          verifyNoInteractions(updates, changes); // Whatever is published, is published after the commit.
          if (commitFails) {
            throw new IllegalStateException("commit failed");
          }
          return result;
        }
      };
  private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
  private final ApplyPayinEventService service =
      new ApplyPayinEventService(
          payins,
          ledger,
          transactions,
          new PaymentViews(
              new AssetCatalog(
                  List.of(new Asset("USDC", List.of(new AssetNetwork("POLYGON", 6, 5))))),
              new BlockExplorers(Map.of("POLYGON", "https://explorer.example")),
              new PaymentUris(
                  Map.of("POLYGON", 80002L), Map.of("USDC", Map.of("POLYGON", "0xcontract"))),
              clock),
          updates,
          changes,
          clock);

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
    verifyNoInteractions(updates, changes);
  }

  @Test
  @DisplayName("[F2 5.4] publishes the new view to the link of the order, after the commit")
  void publishesAfterTheCommit() {
    service.apply(stored(awaitingPayment()).id(), DETECT);

    ArgumentCaptor<PaymentView> view = ArgumentCaptor.forClass(PaymentView.class);
    verify(updates).publish(eq("token"), view.capture());
    assertThat(view.getValue().status()).isEqualTo(PayinStatus.DETECTED);
    assertThat(view.getValue().version()).isEqualTo(3);
  }

  @Test
  @DisplayName("[F3 6.1] tells the console the id and the new version, after the commit")
  void tellsTheConsoleTheNewVersion() {
    UUID id = stored(awaitingPayment()).id();

    service.apply(id, DETECT);

    verify(changes).publish(id, 3);
  }

  @Test
  @DisplayName("[F2 5.5] publishes nothing if the commit fails")
  void publishesNothingIfTheCommitFails() {
    commitFails = true;
    UUID id = stored(awaitingPayment()).id();

    assertThatThrownBy(() -> service.apply(id, DETECT)).hasMessage("commit failed");

    verify(payins).save(any());
    verifyNoInteractions(updates, changes);
  }

  private static Payin confirmed() {
    return awaitingPayment().apply(DETECT, NOW).apply(new PayinEvent.ConfirmationsAdded(5), NOW);
  }

  @Test
  @DisplayName("[F3 1.1] records nothing for a change that moves no money")
  void recordsNothingForOtherChanges() {
    service.apply(stored(awaitingPayment()).id(), DETECT);

    verifyNoInteractions(ledger);
  }

  @Test
  @DisplayName("[F3 1.1] records the movement of a settled order")
  void recordsTheMovementOfASettledOrder() {
    UUID id = stored(confirmed()).id();
    service.apply(id, new PayinEvent.Settled());

    verify(ledger)
        .record(
            id,
            new LedgerMovement(LedgerMovement.Type.CREDIT, new Amount(BigInteger.TEN)),
            NOW);
  }

  @Test
  @DisplayName("[F3 1.3] publishes nothing if the ledger fails")
  void publishesNothingIfTheLedgerFails() {
    doThrow(new IllegalStateException("ledger failed")).when(ledger).record(any(), any(), any());
    UUID id = stored(confirmed()).id();

    assertThatThrownBy(() -> service.apply(id, new PayinEvent.Settled()))
        .hasMessage("ledger failed");

    verifyNoInteractions(updates, changes);
  }
}
