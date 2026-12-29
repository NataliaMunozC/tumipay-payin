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
  private static final PayinEvent SETTLE = new PayinEvent.Settled();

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
        base.transaction());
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
        .isEqualTo(new Transaction("0xhash", 100L, "0xpayer", new Amount(AMOUNT), 0));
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
    List<PayinEvent> events = List.of(ASSIGN, DETECT, confirmations(1), SETTLE);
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
      case PayinEvent.PaymentDetected e -> status == PayinStatus.AWAITING_PAYMENT;
      case PayinEvent.ConfirmationsAdded e -> status == PayinStatus.DETECTED;
      case PayinEvent.Settled e -> status == PayinStatus.CONFIRMED;
    };
  }

  @ParameterizedTest(name = "{0} rejects {1}")
  @MethodSource("invalidPairs")
  @DisplayName("[9.9] rejects every other state and event pair")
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
}
