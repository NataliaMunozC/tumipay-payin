# Tasks — Real Time and Hard Cases (`tiempo-real`)

**Status:** Approved (2026-12-29)
**Date:** 2026-12-29
**Requirements:** ./requirements.md
**Design:** ./design.md

## How to use this document

- One task at a time, in order. The next one starts only with the user's explicit approval.
- TDD: failing test, code, verification. Test names start with their criterion and the
  feature, for example `[F2 3.1]`, because feature 1 already uses the same numbers.
- **Verify** means `npm run typecheck`, `npm test` and `npm run lint`, plus what the task adds.
- To close a task: run Verify, fill in its Outcome, mark it `[x]` twice, add an entry to
  `docs/bitacora.md` and propose the commit. **The user makes every commit**, without AI attribution.
- `task-verifier` runs at two points: after T5 for the BFF (T1–T5) and after T8 for the page (T6–T8).
- If the code and the spec disagree, stop and ask.

Status: `[ ]` pending, `[~]` in progress, `[x]` done, `[!]` blocked.

## Task overview

- [x] **T1** — Contract
- [x] **T2** — Domain: amounts, expiration, reorg and duplicates
- [x] **T3** — Persistence and expiration job
- [x] **T4** — SSE channel
- [x] **T5** — Simulator and script scenarios
- [x] **T6** — `PaymentStore` with reconnection
- [x] **T7** — States and notices on the payment page
- [x] **T8** — Countdown and QR code

## Requirements coverage

| Criterion | Task(s) |
|---|---|
| 1.1, 1.2, 1.3, 1.4 | T2 |
| 2.1 | T3 |
| 2.2, 2.3, 2.4 | T2 |
| 3.1, 3.2, 3.3, 3.5 | T2 |
| 3.4 | T2, T3 |
| 3.6, 3.9 | T4 |
| 3.7, 3.10 | T7 |
| 3.8 | T7 (amount and address), T8 (QR code and countdown) |
| 4.1, 4.2 | T2, T3 |
| 4.3, 4.4, 4.5 | T2 |
| 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9 | T4 |
| 5.10 | T1 |
| 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.10, 6.11, 6.12, 6.15 | T6 |
| 6.7, 6.8, 6.9 | T6 (state), T7 (warning) |
| 6.13, 6.14 | T7 |
| 7.1, 7.4, 7.5 | T8 |
| 7.2, 7.3 | T6 (server clock and `refresh()`), T8 (countdown) |
| 8.1, 8.2 | T4 |
| 8.3, 8.4, 8.5, 8.6 | T8 |
| 9.1 | T4 |
| 9.2, 9.3, 9.4 | T7; T8 repeats 9.4 for the QR code and the countdown |
| 10.1, 10.2, 10.3, 10.4, 10.5, 10.6 | T5 |
| 11.1 | T8 |
| 11.2 | T7, T8 |
| 11.3 | T8 (manual), e2e loop |
| 11.4 | T4 |

## Tasks

### T1 — Contract

- **Status:** `[x]`
- **Traces to:** 5.10; design "Contract"
- **Depends on:** none

**Objective:** The contract describes the new fields, the channel and the simulator events, and the BFF
already sends the new fields.

1. **Test (red):** `OpenApiContractTest` covers the additions; its amount check leaves out the simulator's
   `amount`, which is a choice and not a quantity. `PaymentViewIT` fails until the BFF sends the new fields.
2. **Implement (green):** `openapi.yaml`, `contracts/events.md`, `npm run api:generate`, and the test fixtures
   that need `reorg_detected`. The BFF view and its response gain the 3 fields and `HoldReason`, with
   `null`, `null` and `false`; T4 fills them.
3. **Verify:** as above.
4. **Close:** `feat: define the real-time contract`

**Decision log:**

- `HoldReason` lives in the domain, because T2 uses it there.
- The simulator's `amount` has its own schema, `SimulatorAmount`. The amount check still requires digits in
  the two real amounts.
- The generator also creates a client function for the channel. Nobody uses it: the page reads the channel
  with `EventSource` (T6).

**Outcome:** Done on 2026-12-29. The contract tests, the exact-fields test of the BFF and the frontend type
check failed before the change. `typecheck`, `test` and `lint` pass (286 frontend and 3 script tests, 127
BFF unit tests and 98 integration tests). In the first run, 3 frontend tests timed out while the BFF suite
ran at the same time; alone, all passed. The new fields are empty until T4.

### T2 — Domain: amounts, expiration, reorg and duplicates

- **Status:** `[x]`
- **Traces to:** 1.1–1.4, 2.2–2.4, 3.1–3.5, 4.1–4.5; design "Domain"
- **Depends on:** T1

**Objective:** The order applies every transition of requirements 1–4, and rejects the rest.

1. **Test (red):** `PayinTest`: each valid transition with its state, reason and version; every other pair of
   state and event is rejected, using a transfer with another hash; detection and reorg just before and
   exactly at the expiration time; an order past its time still confirms and settles; a repeated hash in
   each state that has a transaction, and after a reorg, both on time and late.
2. **Implement (green):** the events, `Payin.holdReason` and `Transaction.reverted`. The repository changes only
   to compile; T3 stores the new data. Add the direct transition of 2.4 to `docs/diagramas.md`
   (approved on 2026-12-29).
3. **Verify:** as above. The existing integration tests pass unchanged.
4. **Close:** `feat(bff): handle late, wrong and reverted payments`

**Decision log:**

- The repeated transfer is checked before the status, so it changes nothing in any state (4.1).
- After a reorg, the order keeps the reverted transaction as its current one until another arrives. An order
  that then expires stays `EXPIRED`, and no longer reports the reorg.
- A late transfer is held with 0 confirmations: `ON_HOLD` accepts no more events in this application.
- `rejectsInvalidPairs` now detects a transfer with another hash. With the same one, 4.1 would answer first
  and 4.3 would not be tested.

**Outcome:** Done on 2026-12-29. The tests did not compile before the code existed. `typecheck`, `test` and
`lint` pass (286 frontend and 3 script tests, 169 BFF unit tests and 98 integration tests; the existing
integration tests did not change). Three faults introduced in a copy (the exact limit, a reverted transfer
that reappears, and a reorg after settling) were detected. The hold reason and the reverted mark are not
stored until T3.

### T3 — Persistence and expiration job

- **Status:** `[x]`
- **Traces to:** 2.1, 3.4, 4.1, 4.2; design "Persistence and expiration"
- **Depends on:** T2

**Objective:** The new data survives in PostgreSQL, and unpaid orders expire by themselves.

1. **Test (red):**
   - With PostgreSQL: the new data is read back; after a reorg, a different transfer becomes the current one
     and the reverted one stays; the reverted transfer detected again updates its own row; a repeated
     transfer changes no row; `ExpirePayins` expires only overdue `AWAITING_PAYMENT` orders.
   - With Mockito: `ApplyPayinEventService` does not save an unchanged order; `ExpirePayins` continues after
     a rejection.
   - One test turns the job on, with its normal interval: an overdue order expires within 10 seconds.
2. **Implement (green):** `schema.sql`, the repository, `ApplyPayinEventService`, `ExpirePayins` and its job,
   turned off for the tests in `src/test/resources/config/application.yml`. The property turns off only this
   job, not scheduling: T4 needs it. `CreatePayinIT` and `PaymentViewIT` insert transactions with SQL, so
   they must also set `current_tx_hash`.
3. **Verify:** as above. Recreating the local database deletes its orders: **ask the user first**.
4. **Close:** `feat(bff): expire unpaid orders`

**Decision log:**

- The job takes up to 100 orders per run, the oldest first. The rest wait 5 seconds for the next run.
- Each order expires in its own transaction and through `ApplyPayinEvent`, so it is locked and checked again:
  a transfer that arrives after the search wins.
- `ApplyPayinEventService` does not save when the domain returns the same order. This is what keeps a
  repeated transfer from changing any row.
- The test with the job on runs in its own Spring context, with its own database.

**Outcome:** Done on 2026-12-29. The tests did not compile before the code existed. `typecheck`, `test` and
`lint` pass (286 frontend and 3 script tests, 172 BFF unit tests and 105 integration tests). Five faults
introduced in a copy were detected. The local database was recreated, with
the user's approval.

### T4 — SSE channel

- **Status:** `[x]`
- **Traces to:** 3.6, 3.9, 5.1–5.9, 8.1, 8.2, 9.1, 11.4; design "Real-time channel (BFF)"
- **Depends on:** T1, T3

**Objective:** Whoever has the link receives each stored change at once.

1. **Test (red):** first the view, then the channel.
   - Unit tests of `PaymentUris` and `PaymentViews`; `PaymentViewIT` with the test network explorers.
   - Unit test of `ApplyPayinEventService`: it publishes after the commit, and nothing if the commit fails or
     the order comes back unchanged.
   - `PaymentChannelIT` over real HTTP for 5.1–5.9 and 11.4. With the default heartbeat, the channel is still
     open after 35 seconds and has received at least two. With a short one, a browser that leaves is released
     at the next heartbeat and the others keep receiving.
2. **Implement (green):** the port, the view builders, the SSE adapter, its security rule and the shutdown limit.
3. **Verify:** as above. Read the channel with `curl -N` through the Angular proxy, and stop the BFF with
   Ctrl+C while it is open: it ends in about 2 seconds.
4. **Close:** `feat(bff): push order changes in real time`

**Decision log:**

- The channel lives next to `PaymentController`, because both send the same `PaymentResponse`, now in its
  own file.
- The disconnection test is in `PaymentChannelDisconnectIT`, apart from `PaymentChannelIT`: the short
  heartbeat needs its own Spring context.
- Messages of one channel are sent in separate threads, so two close changes may arrive in the wrong
  order. The version rule of the page (6.3) covers it.
- `payin.channel.heartbeat` sets the interval. One timer serves all the channels, so the first heartbeat
  of each one arrives after 15 seconds or less.
- When the BFF stops with a channel open, Spring logs two warnings. They do not include the token.

**Outcome:** Done on 2026-12-29. The tests did not compile before the code existed. `typecheck`, `test` and
`lint` pass (286 frontend and 3 script tests, 182 BFF unit tests and 113 integration tests). Five faults
introduced in two copies were detected. `curl -N` through the Angular proxy received the views and the
heartbeats, and Ctrl+C stopped the BFF in 2.3 seconds with a channel open.

### T5 — Simulator and script scenarios

- **Status:** `[x]`
- **Traces to:** 10.1–10.6; design "Contract" (simulator events)
- **Depends on:** T4

**Objective:** One command reproduces each scenario.

1. **Test (red):** `SimulatorIT`: the events of each scenario lead to the state and reason of 10.3; both
   repeats arrive through an open channel and change no row; the new 400 and 409 cases.
   `SimulatorDisabledIT`: no remembered views without `dev`. `simulate-payin.test.mjs`: the events that each of
   the 9 scenarios sends, the default one and an unknown one.
2. **Implement (green):** the simulator events, the two remembered views and `--scenario`.
3. **Verify:** as above, and run the 9 scenarios against the BFF, each with a new order. Then
   `task-verifier` for T1–T5.
4. **Close:** `feat: simulate every payment scenario`

**Decision log:**

- `RecentUpdates` stands between the use cases and the SSE channel. Without the `dev` profile it does not
  exist, and the updates go straight to the channel.
- A repeated view goes straight to the channel too: it does not count as a new update.
- After the BFF restarts there are no remembered views, so repeating one gives 409 until the next change.
- `failed` fails from `CONFIRMED`: with a transfer sent, the only state that accepts it.
- `out-of-order` repeats the `AWAITING_PAYMENT` view right after `DETECTED`, so a page that accepted it
  would visibly go back a step.

**Outcome:** Done on 2026-12-29. 11 script tests failed and the BFF tests did not compile before the code
existed. `typecheck`, `test` and `lint` pass (287 frontend and 15 script tests, 183 BFF unit tests and 129
integration tests). Four faults introduced in a copy were detected. The 9 scenarios reached their result
against a real BFF, and the channel showed the repeated and the older update. `task-verifier` audited T1–T5:
every traced criterion is verified. It found one state missing in the tests of T2 (a repeated transfer in
`FAILED`), now added.

### T6 — `PaymentStore` with reconnection

- **Status:** `[x]`
- **Traces to:** 6.1–6.12 (6.7–6.9: state), 6.15, 7.2 and 7.3 (store); design "Frontend"
- **Depends on:** T1, T4

**Objective:** The page follows the channel, survives losing it and leaves nothing open.

1. **Test (red):** with fake timers and one shared fake `EventSource`, because jsdom has none:
   - `payment-channel.spec.ts`: each way to lose the channel, silence with and without heartbeats, the waiting
     times and their reset, and nothing left open after unsubscribing.
   - `payment.store.spec.ts`: 6.1–6.12, 6.15, `refresh()` and `serverClock`. Failed retries do not restart the
     polling, and a request still pending when the channel returns cannot bring `stale` back.
   - The feature 1 tests that poll after the first view now do it with the channel down. Their assertions
     stay, except those of permanent polling and of stopping at `SETTLED` (8.1 and 8.2 of feature 1).
2. **Implement (green):** `PaymentChannel`, then the changes in `PaymentStore`. `payment.page.spec.ts` only gains
   the fake. Add the channel to section 5 of `docs/diagramas.md`.
3. **Verify:** as above. Follow an order in the browser while the BFF stops and starts.
4. **Close:** `feat(web): follow payments in real time`

**Decision log:**

- The waiting time is reset by the first view of a channel, not by its opening: a channel that opens and
  fails at once keeps waiting longer each time.
- A message that cannot be read, or a view without a version, counts as a lost channel.
- `refresh()` does nothing while polling, which already asks every 3 seconds. If its request fails, it is
  repeated every 3 seconds until one succeeds or the channel sends a view; otherwise the warning would stay
  on with a healthy channel.
- `[8.1] slow responses never overlap` now waits 9.999 seconds instead of 10, because of the limit of 6.15.

**Outcome:** Done on 2026-12-29. The tests did not compile before the channel existed. `typecheck`, `test`
and `lint` pass (314 frontend and 15 script tests, 183 BFF unit tests and 129 integration tests). Six faults
introduced in a copy were detected. The user checked it in the browser: the channel stayed open with its
heartbeats; with the BFF stopped, the page kept the last state while it retried; and the polling stopped
when the channel returned.

### T7 — States and notices on the payment page

- **Status:** `[x]`
- **Traces to:** 3.7, 3.8, 3.10, 6.7–6.9 (warning), 6.13, 6.14, 9.2–9.4, 11.2; design "Frontend"
- **Depends on:** T5, T6

**Objective:** The payer knows what happened, why, and whether the data is current.

1. **Test (red):** `payment.page.spec.ts`:
   - each hold reason, with its text written literally;
   - after a reorg: the notice and the reference, without the amount, the address or the message that asks to
     send the payment;
   - the warning: with the last state kept, on the first request, and gone with the next view;
   - each new state changes the live region, also when a reorg returns to `AWAITING_PAYMENT`; a new version of
     the same state does not touch it, checked with a `MutationObserver`;
   - the reorg, the warning and each reason join the existing cases of axe and of the test environment
     notice. The `EXPIRED` tests of feature 1 already prove 9.3 and the address in 9.4: keep them.
2. **Implement (green):** `HOLD_MESSAGES`, the notice, the warning and the live region. The region and the
   `role="status"` container exist from the first render. `STATUS_PRESENTATION` keeps its texts. Add the
   reasons to `docs/diagramas.md`, with the texts approved on 2026-12-29.
3. **Verify:** as above. In the browser: `reorg`, `underpaid`, `overpaid` and `late`; `REVERTED`, with a
   `REORG` event after `exact`; and the warning, by stopping and starting the BFF. Then close T25 in the
   `tasks.md` of feature 1, with a reference to this task.
4. **Close:** `feat(web): explain exceptions and stale data`

**Decision log:**

- The live region holds the badge and its message, and is read as a whole (`aria-atomic`). The reorg notice
  is that message, so the return to `AWAITING_PAYMENT` is announced too.
- `REORG_MESSAGE` lives next to `HOLD_MESSAGES`: both are approved texts of `docs/diagramas.md`.
- Trying it, the user noticed that the hold messages did not say what to do. The 4 texts of 9.2 now ask to
  contact support, with the approval of the user (2026-12-29).
- The first version of the `MutationObserver` test proved nothing, because its records had already been
  delivered. It now ends with a change that the observer must see.

**Outcome:** Done on 2026-12-29. 9 page tests failed before the change. `typecheck`, `test` and `lint` pass
(339 frontend and 15 script tests; the BFF did not change since T6, so its tests were not repeated). Four
faults introduced in a copy were detected. The user checked in the browser every hold reason, the reorg
notice and the warning, by stopping and starting the BFF. It also closes T25 of feature 1.

### T8 — Countdown and QR code

- **Status:** `[x]`
- **Traces to:** 3.8 and 9.4 (QR code and countdown), 7.1–7.5, 8.3–8.6, 11.1–11.3; design "Frontend"
- **Depends on:** T6, T7

**Objective:** The payer sees the time left and can scan the payment.

1. **Test (red):** the countdown first, then the QR code.
   - `expiration-countdown.spec.ts`: each second, a wrong device clock, zero reported once, and no live region.
   - `payment-qr.spec.ts`: the drawn matrix of a known URI, and its text alternative.
   - Both specs: a story for every variant, and axe.
   - `payment.page.spec.ts`, rendered with `DeferBlockBehavior.Playthrough`: Testing Library does not load
     `@defer` blocks by default, so "no QR code" would pass without proving anything. The QR code appears next
     to the copyable amount and address; zero asks the BFF once and does not show `EXPIRED`; neither piece
     appears after a reorg or in `EXPIRED`, even if the response has `payment_uri` and `expires_at`; the
     countdown is outside the live region of T7; axe with the QR code loaded.
2. **Implement (green):** `uqr` `0.1.3`, both components and `@defer`, without `on viewport`, which jsdom does not
   support.
3. **Verify:** as above, plus `npm run build-storybook` and `npm --prefix frontend run build`, which must
   list the QR code in its own lazy chunk (8.6). The user scans the QR code, compares it with `payment_uri`,
   and checks 320 px. Then `task-verifier` for T6–T8.
4. **Close:** `feat(web): add countdown and payment QR`

**Decision log:**

- `ServerClock` moved from the store to the countdown, because `shared` must not depend on a feature.
- Zero is final for each expiration time: a clock that arrives slightly behind does not bring the count back
  nor report zero twice.
- The QR code is one SVG path drawn by the template, always dark on white and with a margin of 4 modules.
- If the QR code cannot be downloaded, the page says so and points to the amount and the address.
- `task-verifier` reviewed T6 and T7 (PASS) and T8 (no defects; only the manual check was pending). It found
  that, since T7, an order that stopped existing kept its last state next to the unknown-link message. The
  store now clears the view, with a test. Two tests that it missed were added: the QR code receives the
  `payment_uri` of the order, and the message when it cannot be downloaded.

**Outcome:** Done on 2026-12-29. The tests failed before the change. The frontend `typecheck`, `lint` and
the 370 frontend tests pass; the BFF and script tests were not repeated, because their code did not change. The
QR code is in its own lazy chunk (11 kB) and Storybook builds. A separate reader decoded the drawn code back to
the exact URI. The faults introduced in a copy made 16 tests fail. The user approved the four new texts and
checked in the browser the countdown, the scan, 320 px and the arrival at zero.

## Open items

- After T8: T26, T27 and T29 of feature 1, then the console (feature 3).
- **Planning:** the `Workflow` tool was not available, so the steps of `converge-tasks` were followed by
  hand on 2026-12-29: 8 `planner` agents, one per task, one synthesis and one write.
