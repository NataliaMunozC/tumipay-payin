# Requirements — Real Time and Hard Cases (`tiempo-real`)

**Status:** Approved (2026-12-29)
**Date:** 2026-12-29
**Author:** NataliaMunozC

## Introduction

Feature 1 takes an exact, punctual payment from creation to `SETTLED`. Real payments also arrive late,
with the wrong amount, twice, or are reverted by the network. The payer must see each of those
situations as it happens, without being told that a payment is complete when it is not, and without
being led to pay twice.

This feature pushes every change to the payment page in real time, covers the exception paths of the
state machine, and completes the payment instructions with a countdown and a QR code. The simulator
reproduces each scenario on demand. The backend still decides every state.

## Glossary

Terms of feature 1 (`docs/specs/2026-12-28-flujo-minimo-payin/requirements.md`) keep their meaning.

- **Channel** — the connection through which the BFF pushes order updates to the payment page.
- **Payment view** — the public data of one order, the same in the channel and in
  `GET /api/pay/{token}`.
- **Heartbeat** — a message without order data that proves that the channel is alive.
- **Reorg** — a chain reorganization that removes a transfer that had been observed.
- **Reverted transaction** — a transaction removed by a reorg.
- **Expired order** — an order whose expiration time has passed, whatever its state.
- **Hold reason** — why an order is `ON_HOLD`: `UNDERPAID`, `OVERPAID`, `LATE` or `REVERTED`.

## Requirements

### Requirement 1 — Amount check

**User story:** As a merchant, I want payments of another amount to be held for review, so that only
exact payments are credited.

**Acceptance criteria:**

1.1. WHEN the required confirmations are reached and the received amount equals the order amount THE
     SYSTEM SHALL change the order to `CONFIRMED`.
1.2. WHEN the required confirmations are reached and the received amount is lower THE SYSTEM SHALL
     change the order to `ON_HOLD` with reason `UNDERPAID`.
1.3. WHEN the required confirmations are reached and the received amount is higher THE SYSTEM SHALL
     change the order to `ON_HOLD` with reason `OVERPAID`.
1.4. WHILE a transfer of another amount lacks confirmations THE SYSTEM SHALL keep the order
     `DETECTED`.

### Requirement 2 — Expiration

**User story:** As a merchant, I want unpaid orders to expire, so that nobody pays an old order by
mistake.

**Acceptance criteria:**

2.1. WHEN the expiration time of an `AWAITING_PAYMENT` order passes THE SYSTEM SHALL change it to
     `EXPIRED` within 10 seconds, without any request from the browser.
2.2. IF a transfer is detected before the expiration time THEN THE SYSTEM SHALL NOT expire the order
     while it is `DETECTED` or `CONFIRMED`.
2.3. WHEN a transfer is detected on an `EXPIRED` order THE SYSTEM SHALL record it and change the order
     to `ON_HOLD` with reason `LATE`.
2.4. IF a transfer is detected after the expiration time on an order that is still
     `AWAITING_PAYMENT` THEN THE SYSTEM SHALL treat it as late, as in 2.3.

### Requirement 3 — Chain reorganization

**User story:** As a payer, I want to know that my transfer was reverted, so that I do not assume it
arrived and do not pay twice.

**Acceptance criteria:**

3.1. WHEN a reorg affects a `DETECTED` or `CONFIRMED` order that has not expired THE SYSTEM SHALL
     return it to `AWAITING_PAYMENT`.
3.2. WHEN a reorg affects a `DETECTED` or `CONFIRMED` order that has expired THE SYSTEM SHALL change it
     to `ON_HOLD` with reason `REVERTED`.
3.3. WHEN a reorg affects a `SETTLED` order THE SYSTEM SHALL change it to `ON_HOLD` with reason
     `REVERTED`.
3.4. WHEN a reorg is applied THE SYSTEM SHALL keep the transaction, marked as reverted.
3.5. WHEN a reorg is applied THE SYSTEM SHALL increase the order version, as with any other change.
3.6. WHILE an order is `AWAITING_PAYMENT` because of a reorg THE SYSTEM SHALL report it in the payment
     view.
3.7. WHILE 3.6 holds THE SYSTEM SHALL show the reorg notice of `docs/diagramas.md` on the payment page.
3.8. WHILE 3.6 holds THE SYSTEM SHALL NOT show the amount to send, the deposit address, the QR code or
     the countdown.
3.9. THE SYSTEM SHALL NOT include a reverted transaction in the payment view.
3.10. WHILE 3.6 holds THE SYSTEM SHALL show the order reference on the payment page, because the notice
      tells the payer to contact support.

### Requirement 4 — Repeated and failed events

**User story:** As a merchant, I want repeated network events to have no effect, so that one transfer
is never counted twice.

**Acceptance criteria:**

4.1. IF a transfer already recorded for the order, and not reverted, is detected again THEN THE SYSTEM
     SHALL leave the order and its version unchanged.
4.2. WHEN a reverted transfer is detected again THE SYSTEM SHALL process it as a new detection.
4.3. IF a different transfer is detected while the order is `DETECTED`, `CONFIRMED`, `SETTLED`,
     `ON_HOLD` or `FAILED` THEN THE SYSTEM SHALL reject it with `INVALID_TRANSITION`.
4.4. WHEN an unrecoverable error is reported for a `CREATED` or `CONFIRMED` order THE SYSTEM SHALL
     change it to `FAILED`.
4.5. IF an event does not apply to the current state THEN THE SYSTEM SHALL leave the order unchanged
     and return HTTP 409 with code `INVALID_TRANSITION`.

### Requirement 5 — Real-time channel

**User story:** As a payer, I want to see each change when it happens, so that I always know the state
of my payment.

**Acceptance criteria:**

5.1. THE SYSTEM SHALL offer a channel per payment link, without a session.
5.2. IF the link token is unknown THEN THE SYSTEM SHALL return HTTP 404 with code `PAYIN_NOT_FOUND`.
5.3. WHEN a channel opens THE SYSTEM SHALL send the current payment view.
5.4. WHEN a change to the order is stored THE SYSTEM SHALL send the new payment view to every open
     channel of that order.
5.5. IF a change is not stored THEN THE SYSTEM SHALL NOT send it.
5.6. THE SYSTEM SHALL include the order version in every update.
5.7. THE SYSTEM SHALL send only the public data of the payment view, without payer data, `payin_id` or
     `client_order_id`.
5.8. WHILE a channel is open THE SYSTEM SHALL send a heartbeat every 15 seconds, as a named event and
     not as an SSE comment, which the browser does not deliver to the page.
5.9. WHEN a browser disconnects THE SYSTEM SHALL release its channel without affecting the others.
5.10. THE SYSTEM SHALL document the channel, its message types and the version in the contract.

### Requirement 6 — Updates on the payment page

**User story:** As a payer, I want the page to recover by itself from a lost connection, so that I can
trust what it shows.

**Acceptance criteria:**

6.1. WHEN the page opens THE SYSTEM SHALL request the payment view and then open the channel.
6.2. WHEN an update with a higher version arrives THE SYSTEM SHALL show it without reloading.
6.3. IF an update has a version equal to or lower than the displayed one THEN THE SYSTEM SHALL ignore
     it, whether it came from the channel or from a request.
6.4. IF the channel fails, or 35 seconds pass without any message THEN THE SYSTEM SHALL close it and
     request the payment view immediately and then every 3 seconds.
6.5. WHILE the channel is down THE SYSTEM SHALL try to reopen it after 1, 2, 4, 8 and 16 seconds, and
     then every 30 seconds.
6.6. WHEN the channel reopens THE SYSTEM SHALL stop polling and reset the waiting time, without another
     request: the view that the channel sends (5.3) is enough.
6.7. IF a request for the payment view fails THEN THE SYSTEM SHALL keep the last known state and show
     "No pudimos actualizar el estado. Puede estar desactualizado; seguimos intentando."
6.8. IF the first request fails THEN THE SYSTEM SHALL show the same warning instead of only the loading
     state, and keep trying.
6.9. WHEN the payment view is received again THE SYSTEM SHALL remove the warning.
6.10. WHEN the order reaches `FAILED` THE SYSTEM SHALL close the channel and stop polling.
6.11. WHILE the order is `SETTLED` THE SYSTEM SHALL keep the channel, because a reorg can still change
      the order.
6.12. WHEN the payer leaves the page or opens another link THE SYSTEM SHALL close the channel and stop
      its polling and its retries.
6.13. WHEN the order state changes THE SYSTEM SHALL announce the new state to screen readers.
6.14. WHILE the state remains the same THE SYSTEM SHALL NOT repeat the announcement.
6.15. IF a request for the payment view has no answer after 10 seconds THEN THE SYSTEM SHALL treat it as
      failed, as in 6.7 and 6.8.

### Requirement 7 — Countdown

**User story:** As a payer, I want to know how much time I have left, so that I pay before the order
expires.

**Acceptance criteria:**

7.1. WHILE the order is `AWAITING_PAYMENT`, except as in 3.8, THE SYSTEM SHALL show the remaining time,
     updated every second.
7.2. THE SYSTEM SHALL calculate the remaining time from the server time, so that a wrong device clock
     does not change it.
7.3. WHEN the countdown reaches zero THE SYSTEM SHALL request the payment view and say that it is
     checking the order.
7.4. THE SYSTEM SHALL NOT show an order as expired until the BFF reports `EXPIRED`.
7.5. THE SYSTEM SHALL NOT announce the countdown to screen readers every second.

### Requirement 8 — QR code

**User story:** As a payer, I want to scan the payment data, so that I do not copy it by hand.

**Acceptance criteria:**

8.1. WHILE the order is `AWAITING_PAYMENT`, except as in 3.8, THE SYSTEM SHALL include in the payment view
     an EIP-681 URI with the token contract, chain, deposit address and exact amount in minor units.
8.2. THE SYSTEM SHALL use test network identifiers and invented token contracts, so that a scan cannot
     move real funds.
8.3. WHILE the order is `AWAITING_PAYMENT`, except as in 3.8, THE SYSTEM SHALL show that URI as a QR
     code.
8.4. THE SYSTEM SHALL give the QR code a text alternative.
8.5. WHILE the QR code is shown THE SYSTEM SHALL keep the amount and the address visible and copyable.
8.6. THE SYSTEM SHALL download the QR code separately from the rest of the page.

### Requirement 9 — Content of exception states

**User story:** As a payer, I want to know why my payment is on hold, so that I can explain it to
support.

**Acceptance criteria:**

9.1. WHILE the order is `ON_HOLD` THE SYSTEM SHALL include the hold reason in the payment view, and in no
     other state.
9.2. WHILE the order is `ON_HOLD` THE SYSTEM SHALL show the message of its reason:

     | Reason | Message |
     |---|---|
     | `UNDERPAID` | Tu pago está en revisión: recibimos menos del monto indicado. Contacta a soporte con esta referencia. |
     | `OVERPAID` | Tu pago está en revisión: recibimos más del monto indicado. Contacta a soporte con esta referencia. |
     | `LATE` | Tu pago está en revisión: llegó después del vencimiento. Contacta a soporte con esta referencia. |
     | `REVERTED` | Tu pago está en revisión: la red revirtió la transferencia. No vuelvas a pagar todavía: contacta a soporte con esta referencia. |

     Changed on 2026-12-29 with the approval of the user, after trying T7: each message now says what to do.

9.3. WHILE the order is `EXPIRED` THE SYSTEM SHALL tell the payer not to send funds and what to do if
     they already did.
9.4. WHILE the order is `EXPIRED` THE SYSTEM SHALL NOT show the deposit address, the QR code or the
     countdown.

### Requirement 10 — Simulator scenarios

**User story:** As an evaluator, I want to reproduce each scenario with one command, so that I can check
the hard cases.

**Acceptance criteria:**

10.1. WHERE the development profile is active THE SYSTEM SHALL accept simulator events for an exact,
      lower or higher payment, immediate expiration, a reorg and an unrecoverable error.
10.2. WHERE the development profile is active THE SYSTEM SHALL be able to send again through the channel
      the last update of an order, or the one before it, without changing the order.
10.3. WHEN the evaluator runs the script with a scenario THE SYSTEM SHALL lead the order to this result:

      | Scenario | Result |
      |---|---|
      | `exact` | `SETTLED` |
      | `underpaid` | `ON_HOLD`, `UNDERPAID` |
      | `overpaid` | `ON_HOLD`, `OVERPAID` |
      | `late` | `ON_HOLD`, `LATE` |
      | `expired` | `EXPIRED` |
      | `reorg` | `AWAITING_PAYMENT` with the reorg notice |
      | `duplicate` | `SETTLED`, after a repeated transfer and a repeated update |
      | `out-of-order` | `SETTLED`, after an older update |
      | `failed` | `FAILED` |

10.4. WHEN no scenario is given THE SYSTEM SHALL run `exact`.
10.5. IF the scenario does not exist THEN THE SYSTEM SHALL list the valid ones and end with an error.
10.6. WHERE the development profile is not active THE SYSTEM SHALL NOT offer any of these events.

### Requirement 11 — Quality of the new interface

**User story:** As a person using a keyboard, a screen reader or a phone, I want the new content to be
usable, so that I can pay without help.

**Acceptance criteria:**

11.1. THE SYSTEM SHALL document the countdown and the QR code in Storybook with all their variants.
11.2. THE SYSTEM SHALL produce no automated accessibility violations (axe, WCAG 2.2 AA rules) in the new
      components and in each state of the payment page.
11.3. THE SYSTEM SHALL show the payment page, QR code included, without horizontal scrolling at a width
      of 320 px.
11.4. THE SYSTEM SHALL NOT write the link token to the logs when a channel opens, fails or closes.

## Changes to feature 1

This feature changes these approved criteria of `flujo-minimo-payin`:

| Criterion | Before | Now |
|---|---|---|
| 7.2, 7.3, 7.4 | Always while `AWAITING_PAYMENT` | They do not apply while 3.8 holds |
| 7.10 | Badge, basic message and reference | Extended with the hold reasons (9.2) and the `EXPIRED` instructions (9.3) |
| 8.1, 8.2 | Polling every 3 seconds until `SETTLED` or `FAILED` | Polling only while the channel is down (6.4, 6.6); `SETTLED` keeps the channel (6.11) |
| 8.5, 8.6, 11.3, 11.4 | Pending in T25 | Covered by 6.7–6.9, 6.13 and 6.14, which close T25 |
| 9.7 | Required confirmations always give `CONFIRMED` | It depends on the amount (1.1–1.3) |
| 9.5 | Only the exact amount | Also a lower or higher amount (10.1) |
| 10.4 | `traceparent` in every request | Every request except the SSE connection: `EventSource` cannot send headers |

## Out of scope

- Merchant console: list, detail, exceptions tray, balances, and real time in the order detail (feature 3).
- Stellar and the destination memo. `address_memo` stays in the contract, unused. The README declares it.
- Resolving an `ON_HOLD` order, and refunds.
- Adding up several transfers for one order.
- Several BFF instances: open channels live in the memory of one.
- Web Vitals, SLI and the final accessibility and security review (feature 4).
- T26, T27 and T29 of feature 1, which follow this feature.
