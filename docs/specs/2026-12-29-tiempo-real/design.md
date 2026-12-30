# Design — Real Time and Hard Cases (`tiempo-real`)

**Status:** Approved (2026-12-29)
**Date:** 2026-12-29
**Requirements:** ./requirements.md

Only what changes from feature 1. Everything else is as in
`docs/specs/2026-12-28-flujo-minimo-payin/design.md`.

## Overview

The domain gains the exception transitions. After each stored change, the BFF pushes the whole payment
view through Server-Sent Events (SSE). The page takes views from the channel or from polling, through
one version rule, so duplicates and disorder need no special case.

```mermaid
flowchart LR
    sim["Simulator (dev)"] --> apply["ApplyPayinEvent"]
    timer["Expiration job, every 5 s"] --> apply
    apply -->|1. commit| db[("PostgreSQL")]
    apply -->|2. publish| hub["SSE adapter"]
    hub -->|payment, heartbeat| channel["PaymentChannel"]
    rest["GET /api/pay/{token}"] -->|first view, fallback| store["PaymentStore"]
    channel --> store --> page["PaymentPage"]
```

## Contract

**`PaymentView`, new fields**

| Field | Type | When |
|---|---|---|
| `payment_uri` | string, nullable | `AWAITING_PAYMENT` without a reorg |
| `hold_reason` | `UNDERPAID`, `OVERPAID`, `LATE`, `REVERTED`, nullable | Only `ON_HOLD` |
| `reorg_detected` | boolean, required | `true` only in `AWAITING_PAYMENT` after a reorg |

**`GET /api/pay/{token}/events`** — `text/event-stream`, public. 404 `PAYIN_NOT_FOUND` as JSON.
OpenAPI describes the route; `contracts/events.md` describes the messages:

```
event: payment            event: heartbeat
id: 7                     data: {"server_time":"..."}
data: <PaymentView>
```

`id` is the version. The BFF ignores `Last-Event-ID`: the first message is always the current view.

**Simulator, new events**

| Event | Effect |
|---|---|
| `DETECT_PAYMENT` with `amount`: `EXACT` (default), `LOWER`, `HIGHER` | One minor unit less or more. `LOWER` on an order of one unit: 400 `OUT_OF_RANGE` |
| `REPEAT_PAYMENT` | Reports the last transfer again, with the same hash |
| `EXPIRE`, `REORG`, `FAIL` | The domain events below |
| `REPEAT_UPDATE`, `REPEAT_PREVIOUS_UPDATE` | Sends the last view, or the one before, again. The order does not change |

The last two views of each order are kept in memory, only in the `dev` profile. A repeat with nothing to repeat gives 409 `INVALID_TRANSITION`.

## Domain

`PayinEvent` gains `Expired`, `Reorged` and `Failed`. `Payin` gains `holdReason`. `Transaction` gains
`reverted`.

- **Expired order:** `now >= expiresAt`. `Expired` moves `expiresAt` to `now` if it was later, so an
  order expired by the simulator is also late for the other rules.
- **`PaymentDetected`**, in this order:
  1. Same hash as the current, non-reverted transaction: returns the same order (4.1).
  2. `EXPIRED`, or `AWAITING_PAYMENT` already past its time: `ON_HOLD`, `LATE`.
  3. `AWAITING_PAYMENT`: `DETECTED`.
  4. Any other state: `InvalidTransitionException`.
- **`ConfirmationsAdded`:** when complete, compares the received amount with the order amount.
- **`Reorged`:** marks the transaction as reverted, then follows 3.1–3.3.
- `reorgDetected()` is derived: `AWAITING_PAYMENT` with a reverted transaction. It is not stored.

`ApplyPayinEventService` neither stores nor publishes when the order comes back unchanged. Otherwise
it publishes after `TransactionRunner.run` returns, that is, after the commit (5.4, 5.5).

## Persistence and expiration

```sql
payins:        + hold_reason text, + current_tx_hash text
transactions:  + reverted boolean NOT NULL DEFAULT false
```

An order can now have several transactions, so the query joins the one in `current_tx_hash` instead of
all of them. Storing a transaction again updates its block, confirmations and `reverted`.

`schema.sql` only creates missing tables, so the local database must be recreated with
`docker compose down -v`. It deletes the local orders: ask the user before running it.

- `PayinRepository.findOverdue(Instant now, int limit)` returns ids of `AWAITING_PAYMENT` orders.
- `ExpirePayins` applies `Expired` to each one. If a transfer arrived in between, the transition is
  rejected and the job continues.
- A `@Scheduled` adapter runs it every 5 seconds. `payin.expiration.enabled=false` turns it off in the
  tests, which call `ExpirePayins` directly, so it never changes an order in the middle of another test.

## Real-time channel (BFF)

```java
/** Output port: tells whoever follows an order that it changed. Never throws. */
public interface PaymentUpdates { void publish(String linkToken, PaymentView view); }
```

- `PaymentViews` builds the view from a `Payin`; the GET and the channel share it.
- `PaymentUris` builds
  `ethereum:<contract>@<chain_id>/transfer?address=<address>&uint256=<amount>`. Chains: Sepolia
  (`11155111`) and Amoy (`80002`). Contracts are invented and live in configuration.
- `explorer_url` uses the same test networks: `sepolia.etherscan.io` and `amoy.polygonscan.com`. This
  changes the addresses of feature 1.
- `SsePaymentUpdates` keeps the `SseEmitter`s of each token in memory. On opening, it **registers first
  and reads the view after**, so a change in between is not lost. Each send runs in its own virtual
  thread, so a slow browser delays nobody.
- **No timeout** (`new SseEmitter(0L)`): without it, Tomcat closes the channel after 30 seconds. Only a
  disconnection or a failed send ends it.
- **A browser that leaves** is noticed at the next send, at the latest the next heartbeat. The interval
  is configurable, so the tests do not wait 15 seconds.
- **Shutdown:** `spring.lifecycle.timeout-per-shutdown-phase: 2s`. An open channel never finishes by
  itself, and the BFF would wait 30 seconds for it.
- Security: the route joins `/api/pay/{token}` as public GET. Logs never include the token.

## Frontend

| Piece | Change |
|---|---|
| `data-access/realtime/payment-channel.ts` | `watch(token): Observable<{ view } \| 'down'>`. Owns the `EventSource`, the 35 s silence limit and the retries (1, 2, 4, 8, 16, 30 s). It closes the `EventSource` on error, because its own retry has no backoff. Unsubscribing closes everything |
| `PaymentStore` | Polls until the first view, then follows the channel. `'down'` starts polling at once; the next channel view stops it. `refresh()` asks once, for the countdown. `stale` still means that the last request failed; a channel view clears it |
| `PaymentStore.serverClock` | `{ serverTime, receivedAt }`, from any view with a later `server_time`, even with the same version. `receivedAt` uses `performance.now()`, which ignores changes to the device clock |
| `expiration-countdown` | Inputs `expiresAt` and `clock`; output `reachedZero`, once. `role="timer"`, without `aria-live`. At zero: "Comprobando la orden…" |
| `payment-qr` | Input `uri`. `uqr` gives the matrix and the template draws one SVG `path`, `role="img"` with a label. Loaded with `@defer`, with a placeholder of the same size |
| `status-presentation.ts` | `HOLD_MESSAGES`, a `Record<HoldReason, string>` with the approved texts |
| `PaymentPage` | Reorg notice in place of the instructions, with the reference; warning in `role="status"`; one `aria-live="polite"` region that depends on the state and its message, not on the version |

`uqr` is pinned to `0.1.3`.

## Error handling

| Condition | Handling | Criterion |
|---|---|---|
| Channel closed, silent or with unreadable data | `'down'`: poll and retry | 6.4, 6.5 |
| A request fails, or has no answer after 10 seconds | Keep the view, show the warning, keep polling | 6.7, 6.8, 6.15 |
| `PAYIN_NOT_FOUND` | Invalid link; stop everything | 5.2 |
| Browser gone | Remove its emitter | 5.9 |
| Event that does not apply | 409, order unchanged | 4.5 |

## Testing strategy

- **Domain (JUnit):** every row of the transitions, valid and invalid, with a fixed clock.
- **BFF integration (Testcontainers):** several transactions per order, the job, and the channel over
  real HTTP: first view, update after commit, none after a rollback, heartbeat, disconnection, and
  still open after 35 seconds.
- **Frontend (Vitest):** a fake `EventSource` and fake timers; axe in every state.
- **Script (`node --test`):** the events of each scenario against the stub server.
- **Manual:** each scenario in the browser, and stopping and restarting the BFF with the page open.

## Design decisions and trade-offs

- **SSE with the whole view per message, polling as fallback, and channels in memory.** See
  `docs/adr/0001-tiempo-real.md`.
- **`current_tx_hash` in the order.** It says which transaction counts without sorting by time.
