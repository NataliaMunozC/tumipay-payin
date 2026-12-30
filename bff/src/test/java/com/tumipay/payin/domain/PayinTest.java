package com.tumipay.payin.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigInteger;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

class PayinTest {

  private static final Instant NOW = Instant.parse("2026-12-28T15:00:00Z");
  private static final BigInteger AMOUNT = new BigInteger("125500000");
  private static final int REQUIRED = 12;

  private static final PayinEvent ASSIGN = new PayinEvent.AddressAssigned("0xdeposit");
  private static final PayinEvent DETECT =
      new PayinEvent.PaymentDetected("0xhash", 100L, "0xpayer", AMOUNT);
  private static final PayinEvent DETECT_OTHER =
      new PayinEvent.PaymentDetected("0xother", 200L, "0xpayer", AMOUNT);
  private static final PayinEvent SETTLE = new PayinEvent.Settled();
  private static final PayinEvent EXPIRE = new PayinEvent.Expired();
  private static final PayinEvent REORG = new PayinEvent.Reorged();
  private static final PayinEvent FAIL = new PayinEvent.Failed();

  /** The orders of these tests last 30 minutes from NOW. */
  private static final Instant EXPIRES_AT = NOW.plusSeconds(30 * 60);
  private static final Instant JUST_BEFORE = EXPIRES_AT.minusNanos(1);

  private static PayinEvent confirmations(int count) {
    return new PayinEvent.ConfirmationsAdded(count);
  }

  private static Payin created() {
    return new Payin(
        UUID.randomUUID(),
        "PAY-0000000000",
        "token",
        PayinStatus.CREATED,
        1,
        new Amount(AMOUNT),
        "USDC",
        "ETHEREUM",
        REQUIRED,
        30,
        null,
        null,
        null,
        null);
  }

  private static Payin awaitingPayment() {
    return created().apply(ASSIGN, NOW);
  }

  private static Payin detected() {
    return awaitingPayment().apply(DETECT, NOW);
  }

  private static Payin confirmed() {
    return detected().apply(confirmations(REQUIRED), NOW);
  }

  private static Payin copyWithStatus(Payin base, PayinStatus status) {
    return new Payin(
        base.id(),
        base.reference(),
        base.linkToken(),
        status,
        base.version(),
        base.amount(),
        base.asset(),
        base.network(),
        base.requiredConfirmations(),
        base.expirationMinutes(),
        base.depositAddress(),
        base.expiresAt(),
        base.transaction(),
        base.holdReason());
  }

  private static Payin settled() {
    return confirmed().apply(SETTLE, NOW);
  }

  private static Payin expired() {
    return awaitingPayment().apply(EXPIRE, EXPIRES_AT);
  }

  /** An order whose transfer, of the given amount, has all its confirmations. */
  private static Payin confirmedWith(BigInteger received) {
    return awaitingPayment()
        .apply(new PayinEvent.PaymentDetected("0xhash", 100L, "0xpayer", received), NOW)
        .apply(confirmations(REQUIRED), NOW);
  }

  private static void assertHeld(Payin payin, HoldReason reason) {
    assertThat(payin.status()).isEqualTo(PayinStatus.ON_HOLD);
    assertThat(payin.holdReason()).isEqualTo(reason);
  }

  @Test
  @DisplayName("[9.3] address assignment moves CREATED to AWAITING_PAYMENT")
  void addressAssignment() {
    Payin next = created().apply(ASSIGN, NOW);

    assertThat(next.status()).isEqualTo(PayinStatus.AWAITING_PAYMENT);
    assertThat(next.depositAddress()).isEqualTo("0xdeposit");
  }

  @Test
  @DisplayName("[9.4] expiration counts from the assignment time")
  void expirationCountsFromAssignment() {
    Instant assignedAt = NOW.plusSeconds(3600);

    Payin next = created().apply(ASSIGN, assignedAt);

    assertThat(next.expiresAt()).isEqualTo(Instant.parse("2026-12-28T16:30:00Z"));
    assertThat(next.apply(DETECT, assignedAt.plusSeconds(60)).expiresAt())
        .isEqualTo(next.expiresAt());
  }

  @Test
  @DisplayName("[9.5] detection records the transaction and moves to DETECTED")
  void detection() {
    Payin next = awaitingPayment().apply(DETECT, NOW);

    assertThat(next.status()).isEqualTo(PayinStatus.DETECTED);
    assertThat(next.transaction())
        .isEqualTo(new Transaction("0xhash", 100L, "0xpayer", new Amount(AMOUNT), 0, false));
  }

  @Test
  @DisplayName("[9.6] confirmations accumulate while DETECTED")
  void confirmationsAccumulate() {
    Payin next = detected().apply(confirmations(5), NOW).apply(confirmations(6), NOW);

    assertThat(next.status()).isEqualTo(PayinStatus.DETECTED);
    assertThat(next.transaction().confirmations()).isEqualTo(11);
  }

  @ParameterizedTest
  @ValueSource(ints = {REQUIRED + 1, Integer.MAX_VALUE})
  @DisplayName("[9.6] confirmations are capped at the required number")
  void confirmationsAreCapped(int count) {
    Payin next = detected().apply(confirmations(1), NOW).apply(confirmations(count), NOW);

    assertThat(next.transaction().confirmations()).isEqualTo(REQUIRED);
  }

  @ParameterizedTest
  @ValueSource(ints = {0, -1})
  @DisplayName("[9.6] a confirmation count below one is rejected")
  void confirmationCountMustBePositive(int count) {
    assertThatThrownBy(() -> confirmations(count)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @DisplayName("[9.7] reaching the required confirmations moves to CONFIRMED")
  void requiredConfirmationsConfirm() {
    Payin next = detected().apply(confirmations(11), NOW).apply(confirmations(1), NOW);

    assertThat(next.status()).isEqualTo(PayinStatus.CONFIRMED);
  }

  @Test
  @DisplayName("[9.8] settlement moves CONFIRMED to SETTLED")
  void settlement() {
    assertThat(confirmed().apply(SETTLE, NOW).status()).isEqualTo(PayinStatus.SETTLED);
  }

  static Stream<Arguments> invalidPairs() {
    List<PayinEvent> events = List.of(ASSIGN, DETECT_OTHER, confirmations(1), SETTLE, EXPIRE, REORG, FAIL);
    return Arrays.stream(PayinStatus.values())
        .flatMap(
            status ->
                events.stream()
                    .filter(event -> !isValid(status, event))
                    .map(event -> Arguments.of(status, event)));
  }

  private static boolean isValid(PayinStatus status, PayinEvent event) {
    return switch (event) {
      case PayinEvent.AddressAssigned e -> status == PayinStatus.CREATED;
      case PayinEvent.PaymentDetected e ->
          status == PayinStatus.AWAITING_PAYMENT || status == PayinStatus.EXPIRED;
      case PayinEvent.ConfirmationsAdded e -> status == PayinStatus.DETECTED;
      case PayinEvent.Settled e -> status == PayinStatus.CONFIRMED;
      case PayinEvent.Expired e -> status == PayinStatus.AWAITING_PAYMENT;
      case PayinEvent.Reorged e ->
          status == PayinStatus.DETECTED
              || status == PayinStatus.CONFIRMED
              || status == PayinStatus.SETTLED;
      case PayinEvent.Failed e ->
          status == PayinStatus.CREATED || status == PayinStatus.CONFIRMED;
    };
  }

  @ParameterizedTest(name = "{0} rejects {1}")
  @MethodSource("invalidPairs")
  @DisplayName("[9.9] [F2 4.3] [F2 4.5] rejects every other state and event pair")
  void rejectsInvalidPairs(PayinStatus status, PayinEvent event) {
    Payin payin = copyWithStatus(confirmed(), status);
    Payin before = copyWithStatus(payin, status);

    assertThatThrownBy(() -> payin.apply(event, NOW))
        .isInstanceOf(InvalidTransitionException.class);
    assertThat(payin).isEqualTo(before);
  }

  @Test
  @DisplayName("[9.10] each event increases the version by one")
  void versionIncreases() {
    Payin created = created();
    Payin awaiting = created.apply(ASSIGN, NOW);
    Payin detected = awaiting.apply(DETECT, NOW);
    Payin confirming = detected.apply(confirmations(1), NOW);
    Payin confirmed = confirming.apply(confirmations(11), NOW);
    Payin settled = confirmed.apply(SETTLE, NOW);

    assertThat(List.of(created, awaiting, detected, confirming, confirmed, settled))
        .extracting(Payin::version)
        .containsExactly(1, 2, 3, 4, 5, 6);
  }

  @ParameterizedTest
  @ValueSource(strings = {"0", "-1"})
  @DisplayName("[9.5] an amount that is not positive is rejected")
  void amountMustBePositive(String value) {
    assertThatThrownBy(() -> new Amount(new BigInteger(value)))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @DisplayName("[F2 1.1] the exact amount is confirmed, without a hold reason")
  void exactAmountIsConfirmed() {
    Payin next = confirmedWith(AMOUNT);

    assertThat(next.status()).isEqualTo(PayinStatus.CONFIRMED);
    assertThat(next.holdReason()).isNull();
  }

  @Test
  @DisplayName("[F2 1.2] one minor unit less is held as UNDERPAID")
  void lowerAmountIsHeld() {
    assertHeld(confirmedWith(AMOUNT.subtract(BigInteger.ONE)), HoldReason.UNDERPAID);
  }

  @Test
  @DisplayName("[F2 1.3] one minor unit more is held as OVERPAID")
  void higherAmountIsHeld() {
    assertHeld(confirmedWith(AMOUNT.add(BigInteger.ONE)), HoldReason.OVERPAID);
  }

  @ParameterizedTest
  @ValueSource(ints = {-1, 1})
  @DisplayName("[F2 1.4] another amount stays DETECTED until its last confirmation")
  void anotherAmountWaitsForItsConfirmations(int difference) {
    BigInteger received = AMOUNT.add(BigInteger.valueOf(difference));
    Payin next =
        awaitingPayment()
            .apply(new PayinEvent.PaymentDetected("0xhash", 100L, "0xpayer", received), NOW)
            .apply(confirmations(REQUIRED - 1), NOW);

    assertThat(next.status()).isEqualTo(PayinStatus.DETECTED);
    assertThat(next.holdReason()).isNull();
  }

  @Test
  @DisplayName("[F2 2.1] an unpaid order expires and keeps its expiration time")
  void unpaidOrderExpires() {
    Payin next = awaitingPayment().apply(EXPIRE, EXPIRES_AT.plusSeconds(5));

    assertThat(next.status()).isEqualTo(PayinStatus.EXPIRED);
    assertThat(next.expiresAt()).isEqualTo(EXPIRES_AT);
  }

  @Test
  @DisplayName("an order expired ahead of time is late from that moment")
  void earlyExpirationMovesTheExpirationTime() {
    assertThat(awaitingPayment().apply(EXPIRE, NOW).expiresAt()).isEqualTo(NOW);
  }

  @Test
  @DisplayName("[F2 2.2] a transfer detected on time confirms and settles after the expiration")
  void detectedOnTimeContinuesAfterTheExpiration() {
    Payin next =
        awaitingPayment()
            .apply(DETECT, JUST_BEFORE)
            .apply(confirmations(REQUIRED), EXPIRES_AT.plusSeconds(60))
            .apply(SETTLE, EXPIRES_AT.plusSeconds(120));

    assertThat(next.status()).isEqualTo(PayinStatus.SETTLED);
  }

  @Test
  @DisplayName("[F2 2.3] a transfer on an EXPIRED order is recorded and held as LATE")
  void transferAfterExpiringIsLate() {
    Payin next = expired().apply(DETECT, EXPIRES_AT.plusSeconds(60));

    assertHeld(next, HoldReason.LATE);
    assertThat(next.transaction().txHash()).isEqualTo("0xhash");
  }

  @Test
  @DisplayName("[F2 2.4] a transfer at the exact expiration time is late, one just before is not")
  void exactExpirationTimeIsLate() {
    assertHeld(awaitingPayment().apply(DETECT, EXPIRES_AT), HoldReason.LATE);
    assertThat(awaitingPayment().apply(DETECT, JUST_BEFORE).status())
        .isEqualTo(PayinStatus.DETECTED);
  }

  static Stream<Payin> unsettled() {
    return Stream.of(detected(), confirmed());
  }

  @ParameterizedTest
  @MethodSource("unsettled")
  @DisplayName("[F2 3.1] [F2 3.4] [F2 3.5] a reorg on time returns to AWAITING_PAYMENT")
  void reorgOnTime(Payin payin) {
    Payin next = payin.apply(REORG, JUST_BEFORE);

    assertThat(next.status()).isEqualTo(PayinStatus.AWAITING_PAYMENT);
    assertThat(next.reorgDetected()).isTrue();
    assertThat(next.holdReason()).isNull();
    assertThat(next.version()).isEqualTo(payin.version() + 1);
    assertThat(next.expiresAt()).isEqualTo(EXPIRES_AT);
    assertThat(next.transaction().txHash()).isEqualTo("0xhash");
    assertThat(next.transaction().reverted()).isTrue();
  }

  @ParameterizedTest
  @MethodSource("unsettled")
  @DisplayName("[F2 3.2] a reorg at the expiration time is held as REVERTED")
  void reorgAfterExpiring(Payin payin) {
    Payin next = payin.apply(REORG, EXPIRES_AT);

    assertHeld(next, HoldReason.REVERTED);
    assertThat(next.transaction().reverted()).isTrue();
    assertThat(next.reorgDetected()).isFalse();
  }

  @Test
  @DisplayName("[F2 3.3] a reorg of a SETTLED order is held as REVERTED, even on time")
  void reorgAfterSettling() {
    Payin next = settled().apply(REORG, NOW);

    assertHeld(next, HoldReason.REVERTED);
    assertThat(next.transaction().reverted()).isTrue();
  }

  @Test
  @DisplayName("[F2 3.1] an order that was never reverted reports no reorg")
  void noReorgWithoutAReversal() {
    assertThat(awaitingPayment().reorgDetected()).isFalse();
    assertThat(detected().reorgDetected()).isFalse();
  }

  static Stream<Payin> withTransfer() {
    return Stream.of(
        confirmed().apply(FAIL, NOW),
        detected(),
        confirmed(),
        settled(),
        confirmedWith(AMOUNT.add(BigInteger.ONE)),
        expired().apply(DETECT, EXPIRES_AT));
  }

  @ParameterizedTest
  @MethodSource("withTransfer")
  @DisplayName("[F2 4.1] the same transfer again changes nothing, not even the version")
  void repeatedTransferChangesNothing(Payin payin) {
    assertThat(payin.apply(DETECT, EXPIRES_AT.plusSeconds(60))).isSameAs(payin);
  }

  @Test
  @DisplayName("[F2 4.2] a reverted transfer that reappears is a new detection")
  void revertedTransferReappears() {
    Payin next =
        detected().apply(confirmations(5), NOW).apply(REORG, NOW).apply(DETECT, JUST_BEFORE);

    assertThat(next.status()).isEqualTo(PayinStatus.DETECTED);
    assertThat(next.transaction().reverted()).isFalse();
    assertThat(next.transaction().confirmations()).isZero();
    assertThat(next.reorgDetected()).isFalse();
  }

  @Test
  @DisplayName("[F2 4.2] a reverted transfer that reappears after the expiration is late")
  void revertedTransferReappearsLate() {
    assertHeld(detected().apply(REORG, NOW).apply(DETECT, EXPIRES_AT), HoldReason.LATE);
  }

  static Stream<Payin> canFail() {
    return Stream.of(created(), confirmed());
  }

  @ParameterizedTest
  @MethodSource("canFail")
  @DisplayName("[F2 4.4] an unrecoverable error moves CREATED and CONFIRMED to FAILED")
  void unrecoverableError(Payin payin) {
    Payin next = payin.apply(FAIL, NOW);

    assertThat(next.status()).isEqualTo(PayinStatus.FAILED);
    assertThat(next.version()).isEqualTo(payin.version() + 1);
  }
}
