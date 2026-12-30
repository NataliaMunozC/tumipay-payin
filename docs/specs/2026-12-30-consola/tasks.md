# Tasks — Merchant Console (`consola`)

**Status:** Approved (2026-12-30)
**Date:** 2026-12-30
**Requirements:** ./requirements.md
**Design:** ./design.md

## Purpose

This document orders the implementation of the approved design and is also its execution log. Each task
traces to the requirements and records the decisions made while implementing it.

## How to use this document

- One task at a time, in order. The next one starts only with the user's explicit approval.
- There are six tasks because the user set that limit (design, "Planning constraints"). A task has several
  red-green cycles: each lettered item is one cycle, done in order. Do not split the tasks.
- TDD: failing test, code, verification. Test names start with their criterion and the feature, for example
  `[F3 3.2]`, because the previous features use the same numbers. Tests marked **(adjustment)** cover the
  adjustments that the user asked for on 2026-12-30: they cannot be dropped or merged into others.
- **Verify** means `npm run typecheck`, `npm test` and `npm run lint`, plus what the task adds.
- To close a task: run Verify, check it with `task-verifier`, fill in its Decision log and Outcome, mark it
  `[x]` in both places, add an entry to `docs/bitacora.md` and propose the commit. **The user makes every
  commit.**
- If the code and the spec disagree, stop and ask. The spec is never changed silently.

## Status legend

| Marker | Meaning |
|--------|---------|
| `[ ]`  | Pending — not started |
| `[~]`  | In progress |
| `[x]`  | Done — tests pass, verified |
| `[!]`  | Blocked — see Decision log |

## Task overview

- [x] **T1** — Contract, ledger and `GET /api/balances`
- [x] **T2** — List with filters and console layout
- [x] **T3** — Order detail, without real time
- [x] **T4** — Exceptions tray and balances screen
- [x] **T5** — Real time of the detail
- [x] **T6** — States of the views and accessibility

## Requirements coverage

| Requirement criterion | Task(s) |
|---|---|
| 1.1 | T1 |
| 1.2 | T1 |
| 1.3 | T1 |
| 1.4 | T1 |
| 1.5 | T1 |
| 1.6 | T1 |
| 1.7 | T1 |
| 1.8 | T1 (exact text in the API), T4 (screen) |
| 2.1 | T2 |
| 2.2 | T2 |
| 2.3 | T2 |
| 2.4 | T2 |
| 2.5 | T2 |
| 2.6 | T2 |
| 2.7 | T2 |
| 3.1 | T2 |
| 3.2 | T2 |
| 3.3 | T2 |
| 3.4 | T2 |
| 3.5 | T2 |
| 3.6 | T2 |
| 3.7 | T2 |
| 3.8 | T2 |
| 4.1 | T3 |
| 4.2 | T3 |
| 4.3 | T3 |
| 4.4 | T3 |
| 4.5 | T3 |
| 4.6 | T3 |
| 4.7 | T3; T5 (stops the channel and the requests) |
| 5.1 | T4 |
| 5.2 | T4 |
| 6.1 | T5 |
| 6.2 | T5 |
| 6.3 | T5 |
| 6.4 | T5 |
| 6.5 | T5 |
| 6.6 | T5 |
| 6.7 | T5 |
| 7.1 | T2 (layout and list), T3 (detail), T4 (tray and balances) |
| 7.2 | T1 (balances), T2 (list), T3 (detail), T5 (channel) |
| 7.3 | T2 (layout), T4 (links of its two screens) |
| 7.4 | T2 (layout), T3 and T4 (their screens) |
| 8.1 | T6 |
| 8.2 | T6 |
| 8.3 | T6 |
| 8.4 | T6 |
| 8.5 | T6 |
| 8.6 | T6 |
| 8.7 | T2, T3, T4 (axe with data), T6 (every state, and keyboard) |
| 8.8 | T2 (table container), T6 (320 px) |

---

## Tasks

### T1 — Contract, ledger and `GET /api/balances`

- **Status:** `[x]`
- **Traces to:** 1.1–1.8, 7.2; design "Contract", "BFF" (ledger, balance), "Local database"
- **Depends on:** none

**Objective:** The contract describes the whole console, every settled or reverted order leaves its entry in
the ledger, and the BFF reports the balance of each asset.

**TDD plan:**

1. **Test (red):**
   - **a. Contract.** `OpenApiContractTest`: the four new operations with their status codes; the exact fields
     of `PayinSummary` and `PayinDetail`, without payer fields or `description`; every amount is text. A
     balance can be `"0"`, which the current pattern `^[1-9][0-9]*$` rejects, so it has its own check. The
     event contract documents the `change` message.
   - **b. Catalog (adjustment).** `AssetCatalogTest`: a catalog whose asset has networks with different
     decimals is rejected, and the message names the asset. With that catalog as a bean, an
     `ApplicationContextRunner` does not start and reports the same message.
   - **c. Movement.** Unit test of the domain: to `SETTLED`, a credit of the order amount; from `SETTLED` to
     `ON_HOLD`, a reversal of the same amount; any other change, nothing, including a reorg before settling.
   - **d. Ledger, with PostgreSQL.** `LedgerIT`: settling stores one credit; a later reorg, one reversal. If
     the entry cannot be stored, because the order already has a credit, the state, version and history stay
     as they were. A second entry of the same type for an order is rejected by the table.
     `ApplyPayinEventServiceTest`: if the ledger fails, nothing is published.
   - **e. Balances.** `BalancesIT`, over HTTP: credits minus reversals, adding both networks of an asset; zero
     for an asset without entries; an amount above 2^53 arrives as exact text; the entries of another merchant
     do not count; `server_time`; 401 without a session.
2. **Implement (green):**
   - `openapi.yaml` and `contracts/events.md` first, then `npm run api:generate`. Write the fields of
     `PayinDetail` in full instead of using `allOf`, because the contract tests do not read `allOf`.
   - The check in the constructor of `AssetCatalog`; the domain movement; `ledger_entries` and the index of
     `payins` in `schema.sql`, both with `IF NOT EXISTS`; the `Ledger` port, called inside the existing
     transaction; the `ConsoleQueries` port with the balances, and their controller. The domain `Payin` has no
     merchant, so the adapter of `Ledger` takes `merchant_id` from the row of the order.
   - Existing tests that must change: `SchemaIT` counts the tables; `amountsAreStrings` in
     `OpenApiContractTest` expects exactly two amounts, all with the current pattern;
     `ApplyPayinEventServiceTest` builds the service, which receives the new port; and every `TRUNCATE` of the
     integration tests must include `ledger_entries`, because it references `payins`.
3. **Verify:** as above. Then recreate the local database with `docker compose down -v`, authorized by the user
   on 2026-12-30, settle an order with `scripts/simulate-payin.mjs` and check its balance.
4. **Close:** `feat(bff): record settled orders in a ledger`

**Decision log:**

- 2026-12-30 — The BFF suites run in parallel over one compilation (`surefire:test` and two groups of
  `failsafe:integration-test`). Every test still runs; `npm test` does not change.
- 2026-12-30 — `GetBalances` completes the zeros from the catalog, so the SQL only knows the ledger. An asset
  removed from the catalog would stop being shown, although its entries stay.
- 2026-12-30 — An asset without networks is also rejected at the start, with the same message. It cannot happen
  with the current configuration.

**Outcome:** Done on 2026-12-30, verified by `task-verifier` (PASS). Settling an order stores one credit and a
later reorg one reversal, in the same transaction as the change of state. `GET /api/balances` reports the exact
balance per asset, only for the merchant of the session. The contract describes the four console routes; the
list, the detail and the channel exist only there until T2, T3 and T5. 196 unit and 153 integration tests in the
BFF, 382 in the frontend and 15 of the scripts pass. The tests of rollback and merchant isolation fail when the
fault is injected. On the recreated local database, 125.50 USDC appeared when settling and went back to 0 after a
reorg.

### T2 — List with filters and console layout

- **Status:** `[x]`
- **Traces to:** 2.1–2.7, 3.1–3.8, 7.1–7.4, 8.7 and 8.8 (table); design "BFF" (`ConsoleQueries`, pagination),
  "Frontend"
- **Depends on:** T1

**Objective:** The merchant finds any order in a paginated list whose filters live in the URL, inside a common
layout.

**TDD plan:**

1. **Test (red):**
   - **a. Filters, with PostgreSQL.** `PayinListIT`, over HTTP:
     - each filter alone, and all together; `created_from` is included and `created_to` excluded, checked at
       the exact instants;
     - `q` finds by `payin_id`, `client_order_id`, reference and `tx_hash`, also of a reverted transaction, and
       not by a part of them;
     - **(adjustment)** `q=abc` gives 200 with an empty list, not a 500. The same for a text with a null
       character, which PostgreSQL does not accept;
     - **(adjustment)** a `payin_id` and a `tx_hash` in capitals find their order; a `client_order_id` with
       another case does not;
     - **(adjustment)** an order with two transactions appears once, both when searching by hash and
       without a search;
     - the confirmations are the ones of the current transaction, and 0 after a reorg;
     - an invalid status, asset, network or date, and `after` together with `before`, give 400
       `VALIDATION_ERROR` with the field;
     - the orders of another merchant never appear, and without a session the answer is 401.
   - **b. Pages, with PostgreSQL.** `PayinPagesIT`:
     - 20 orders per page, the newest first; orders with the same creation date follow their `payin_id`, also
       across two pages;
     - `next_after` and `previous_before` only when that page exists. Exactly 20 orders have no next page;
     - an order created between two pages does not repeat or skip any;
     - **(adjustment)** with a filter by state, the order that marks the position changes its state between two
       pages: the next page neither repeats nor skips, with `after`; and the same with `before`;
     - **(adjustment)** a position that does not exist, is malformed or belongs to another merchant gives 400
       with the field `after` or `before`.
   - **c. URL.** `payin-query.spec.ts`:
     - filters to URL and back; an unknown state, asset, network, page id or day, such as `2026-02-31`, is
       ignored and the others apply;
     - with the time zone in Bogotá, `2026-12-30` goes from `2026-12-30T05:00:00Z` to `2026-12-31T05:00:00Z`,
       and so includes an order created at 8 pm (`2026-12-31T01:00:00Z`). The test sets the zone with
       `vi.stubEnv('TZ', …)` and first checks that it is really applied; in UTC it would prove nothing;
     - a day of 23 hours in a zone that changes its time.
   - **d. Layout.** `console.layout.spec.ts`: links to "Órdenes" and "Nueva orden", with `aria-current` on the
     current one; "Cerrar sesión", with the logout tests that today are in `create-payin.page.spec.ts`; going to
     another screen moves the focus to its `h1`, and changing only the filters does not. With the real routes,
     `/payins` and `/payins/new` without a session go to `/login`, and the login still opens the form.
   - **e. List page.** `payins.page.spec.ts`:
     - the eight data of 2.1, with the shared components, and a link to `/payins/:id`;
     - "Siguiente" and "Anterior" only when they exist; "Actualizar" repeats the same request;
     - a new filter changes the URL and removes `after` and `before`; the back button restores the filters and
       the form;
     - a URL with an asset or network waits for the catalog before asking for the list: an unknown one is not
       sent, and the other filters are. If the catalog fails, the list is still requested, with the values of
       the URL, and the BFF validates them;
     - a start day after the end day shows "La fecha inicial no puede ser posterior a la final.", associated
       with its field, and sends nothing, also when it comes from the URL;
     - a late response of a previous query does not replace the current one;
     - **(adjustment)** a 400 in `after` or `before` goes to the first page with the same filters, without adding
       an entry to the browser history;
     - **(adjustment)** the table is inside a container with `tabindex="0"`, `role="region"` and a label, and
       there are no cards;
     - axe with data.
2. **Implement (green):**
   - BFF: `ConsoleQueries` list and its controller. `q` against `lower(id::text)`, the hash with `EXISTS`, and the
     position looked up only by id and merchant. The page in the opposite direction needs its own existence
     check: the 21st row only answers for the direction that is read. The confirmations of an order are the ones
     of its current transaction, and 0 if it was reverted, as in the payment view.
   - Frontend: `console.layout.ts`, the routes as its children with `sessionGuard`, `payins.page.ts`,
     `payins-table.ts`, `payin-filters.ts` and `payin-query.ts`. The options of asset and network come from
     `CatalogService`; `payin-query.ts` stays pure and receives them as an argument, because the contract types
     both as plain text. The page only covers the request that works and the 400 of the position; T6 adds the
     other states.
   - Until T3 and T4, the layout does not link to screens that do not exist. The link of 2.6 is written now, and
     T3 creates its route.
3. **Verify:** as above, plus `npm run test:e2e`: the form is now inside the layout. If a case fails, fix the
   application or report it; only `generate-tests` writes in `e2e/`. In the browser: filter, reload, go back, and
   scroll the table with the keyboard at 320 px.
4. **Close:** `feat: list and filter orders in the console`

**Decision log:**

- `ConfirmationProgress` has a new `compact` input, which shows only "3 de 5": the text for the payer does not
  fit in a table. It is not in the design; it has its test and its story.
- The filters apply with a button, not on each change, so that writing a search does not send many requests.
- A URL with `after` and `before` keeps only `after`. The BFF rejects both together.
- `task-verifier` found two weak points in the tests, not in the code: the confirmations with two transactions,
  and the form filled from a URL when the catalog arrives later. Both have their test now.
- Known and left out: on a 1280 px screen the date column may need to scroll the table; and a year of more than
  four digits in a date is ignored without a message.

**Outcome:** Done on 2026-12-30, verified by `task-verifier` (PASS), with the labels approved by
the user. 196 unit and 186 integration tests in the BFF, 426 in the frontend and 15 of the scripts pass, and the
e2e suite passes 6/6. The tests of the position, the end of the range, the hash in capitals, the late response, the
23-hour day, the focus and the browser history fail when the fault is injected. In the browser: filter, reload,
back, an unknown position, and the keyboard scroll of the table at 320 px.

### T3 — Order detail, without real time

- **Status:** `[x]`
- **Traces to:** 4.1–4.7, 7.1, 7.2, 7.4, 8.7 (detail); design "Contract" (`PayinDetail`), "Frontend"
- **Depends on:** T2

**Objective:** The merchant sees everything about one order, without any data of the payer.

**TDD plan:**

1. **Test (red):**
   - **a. Detail, with PostgreSQL.** `PayinDetailIT`, over HTTP:
     - an order after a reorg and a second transfer: its history in order, with dates; both transactions, found
       by their hash, with the current one first and the other marked as reverted, each with its explorer link;
       the payment link;
     - an order just created, without address, expiration or transactions;
     - an `ON_HOLD` order with its reason;
     - the response has exactly the fields of the contract, and its text contains neither the name, email,
       document nor description of the order;
     - an unknown id, a malformed one such as `abc` and an order of another merchant give the same 404
       `PAYIN_NOT_FOUND`; without a session, 401.
   - **b. Page.** `payin-detail.page.spec.ts`:
     - the data of 4.1, the history as an ordered list, and the transactions with the reverted ones marked with
       text, not only with color;
     - reference, `payin_id` and `client_order_id` with a copy button;
     - the four hold reasons, with their approved texts written literally;
     - a 404 shows "No encontramos esta orden.", not the message of the payment link;
     - opening another order does not keep the data of the previous one, and a late response of the previous
       order does not replace the current one;
     - the `h1` exists from the first render, so that the layout can focus it; without a session the route goes to
       `/login`; `/payins/new` still opens the form; axe with data.
2. **Implement (green):**
   - BFF: the detail in `ConsoleQueries` and its controller, which reads the id as text because a `UUID` parameter
     would answer 400. Read the order before its history and transactions: if it changes in between, the
     `version` is the older one, and T5 asks again instead of keeping old data. `transactions` has no date and
     the simulator gives random blocks, so the block does not tell which came first: the current transaction
     goes first, and the others by block and hash.
   - Frontend: the route `/payins/:id` after `/payins/new`, `payin-detail.page.ts` and `payin-detail.store.ts`
     with one request. The copied values use `app-address-display`, because `app-copy-button` is internal to
     `shared/ui`. The short hold reasons go next to `HOLD_MESSAGES` and in `docs/diagramas.md`, with the texts
     approved on 2026-12-30. `STATUS_PRESENTATION` does not change, and its messages are not shown: they speak
     to the payer.
3. **Verify:** as above. In the browser, open from the list an order of the `reorg` scenario.
4. **Close:** `feat: show the detail of an order`

**Decision log:**

- The dates of the history include the seconds, because several states can fall in the same minute.
- In the history the icon of "Preparando" does not spin: it is a past state. `StatusBadge` does not change.
- A reverted transaction keeps the confirmations that it had, while the order shows 0.
- Until T6, an error other than the 404 leaves only the heading on the page.
- The browser check used the Playwright library, because its MCP was not available.

**Outcome:** Done on 2026-12-30, verified by `task-verifier` (PASS), with the texts approved by the user.
`GET /api/payins/{payin_id}` returns one order of the merchant of the session, with its history in order and all its
transactions, the current one first. It has exactly the fields of the contract and no data of the payer. An unknown
id, a malformed one and an order of another merchant give the same 404. The page `/payins/:id` shows it, with the
support references to copy and the reason of an order under review. 196 unit and 196 integration tests in the BFF,
446 in the frontend and 15 of the scripts pass. The tests of merchant isolation, order of the history and of the
transactions, late response, change of order, reverted mark, hold reason and order of the routes fail when the
fault is injected. In the browser, an order of the `reorg` scenario opens from the list, with no axe violations and
no horizontal scroll at 320 px.

### T4 — Exceptions tray and balances screen

- **Status:** `[x]`
- **Traces to:** 1.8, 5.1, 5.2, 7.1, 7.3, 7.4, 8.7 (tray and balances); design "Frontend"
- **Depends on:** T1, T2, T3 (hold reasons)

**Objective:** The merchant sees the orders under review with their reason, and the balance of each asset.

**TDD plan:**

1. **Test (red):**
   - **a. Tray.** `exceptions.page.spec.ts`: it asks only for `ON_HOLD`, whatever the URL says; each order with
     its reason and its link to the detail; next, previous and "Actualizar" as in the list, with the page in
     the URL; a position that does not exist goes to the first page; axe with data. The order and the pages of
     the BFF are already proven in T2.
   - **b. Balances.** `balances.page.spec.ts`: one balance per asset, with the amount and the decimals of the
     BFF; an amount above 2^53 is shown exactly; zero is shown as a balance; "Actualizar" asks again; axe with
     data.
   - **c. Navigation.** The layout links to "En revisión" and "Saldos" and marks the current one; both routes
     move the focus to their heading, and without a session go to `/login`.
2. **Implement (green):** `exceptions.page.ts`, which reuses `payins-table.ts` with the reason column and the
   pagination of T2; `balances.page.ts` with `app-amount-display`; both routes and links.
3. **Verify:** as above. In the browser, with an `underpaid` order and a settled one, before and after a reorg.
   No scenario of `scripts/simulate-payin.mjs` reverts a settled order (`reorg` reverts before settling): run
   `exact` and then send `{"type":"REORG"}` to `POST /api/simulator/payins/{payin_id}/events`.
4. **Close:** `feat(web): show orders under review and balances`

**Decision log:**

- `PayinsTable` has a new `withReason` input, off by default, so the list does not change.
- `isUnknownPosition` moved to `payin-query.ts`, because the list and the tray use it.
- With the reason column, the date needs to scroll the table on a 1280 px screen.
- Until T6, a failed first request leaves only the heading and the button, and a failed "Actualizar" keeps the
  data without a warning.

**Outcome:** Done on 2026-12-30, verified by `task-verifier` (PASS), with the texts approved by the user.
`/exceptions` lists only the `ON_HOLD` orders, whatever the URL says, each with its reason and its link to the
detail, with the pagination and "Actualizar" of the list. `/balances` shows the exact balance of each asset with the
decimals of the BFF, also zero and amounts above 2^53. Both are in the navigation, move the focus to their heading
and need a session. 196 unit and 196 integration tests in the BFF, 464 in the frontend and 21 of the scripts pass.
The 14 faults injected in a copy were detected. In the browser, a settled order raised the USDC balance by 125.50,
and a later reorg took it back and put the order in the tray as "Pago revertido"; an underpaid order showed "Pago
insuficiente"; no axe violations at 1280 px and no horizontal scroll of the page at 320 px.

### T5 — Real time of the detail

- **Status:** `[x]`
- **Traces to:** 4.7 (stop), 6.1–6.7, 7.2; design "BFF" (`PayinChanges`), "Frontend" (`event-channel.ts`)
- **Depends on:** T3

**Objective:** The open detail follows its order by itself, and recovers when the channel is lost.

**TDD plan:**

1. **Test (red):** the extraction comes first in each part and adds no behavior: the existing tests of the
   payment channel are its safety net, and must pass without changing what they assert. **(adjustment)** It
   happens here and not in an earlier task.
   - **a. Channel of the BFF.** After extracting the open channels from `SsePaymentUpdates`:
     - `ApplyPayinEventServiceTest`: `PayinChanges` receives the id and the version after the commit, and nothing
       if the commit fails or the order did not change;
     - a unit test like `SsePaymentUpdatesTest`: the channel is registered before the version is read, so a
       change in between is not lost, and it is released if the order is not found;
     - `PayinChannelIT`, over real HTTP with a session: `change` with the current version when it opens and
       after each change, with `id` equal to the version and no other data; heartbeats; nothing about other
       orders;
     - an unknown or malformed id and an order of another merchant give 404; without a session, 401;
     - a browser that leaves is released and logs no error.
   - **b. Channel of the browser.** After extracting `event-channel.ts` from `PaymentChannel`,
     `payin-channel.spec.ts`: it opens the channel of the order, delivers the versions, and an unreadable
     message counts as a lost channel, which is reported and opened again after 1 second. The silence limit and
     the increasing waits are already proven by `payment-channel.spec.ts`, on the same shared code.
   - **c. Store.** `payin-detail.store.spec.ts`, with fake timers:
     - a higher version asks for the detail again; an equal or lower one asks for nothing;
     - a response with a version equal to or lower than the one shown is discarded;
     - a change that arrives while a request is pending is not lost;
     - while the channel is down, one request every 3 seconds, which stop when it returns;
     - if the request after a change fails, it polls until one succeeds;
     - a 404 closes the channel and stops the requests; leaving the page or opening another order does too.
   - **d. Page.** A new state appears without a reload and changes the live region; a new version with the same
     state does not touch it.
2. **Implement (green):**
   - BFF: the shared channels, the `PayinChanges` port and its adapter, the route
     `/api/payins/{payin_id}/events` and the current version in `ConsoleQueries`. Keep the bean name
     `ssePaymentUpdates`, which the simulator uses.
   - Frontend: `event-channel.ts`, the payin channel, and the store on top of it.
   - Test helpers: `ChannelClient` must accept another path and the session cookie, and `FakeEventSource` the
     `change` message. The tests of T3 that open the detail must install `FakeEventSource`, because jsdom has no
     `EventSource`.
3. **Verify:** as above, plus `npm run test:e2e`, because the payment page uses the extracted code. In the browser,
   follow an order with the simulator; stop and start the BFF; and check in the network tab that leaving the
   detail closes the channel.
4. **Close:** `feat: follow the order detail in real time`

**Decision log:**

- `GetPayinDetail` now receives a `UUID`, and the controller turns a malformed id into the 404 for both routes.
- The state of the order moved from the summary to a live region under the heading, which exists before the data.
  One assertion of T3 looks for it there now.
- A newer version cancels the pending request, whose response could be older, and asks again.
- If the first request fails, the page repeats it every 3 seconds, as the payment page does.
- `FAILED` does not close the channel, unlike the payment page: the requirements only stop it when leaving or with
  a 404.
- The development proxy keeps the browser connected when the BFF stops, so the page notices it by the 35 seconds of
  silence, and only then polls.

**Outcome:** Done on 2026-12-30, verified by `task-verifier` (PASS, after a first FAIL). The open detail follows its
order through its own channel, which sends only the version, and polls every 3 seconds while that channel is down.
198 unit and 202 integration tests in the BFF, 485 in the frontend and 21 of the scripts pass, and the e2e suite
passes 6/6. The payment channel tests passed without any change after the extraction. The first check found no
defect in the application, but two weak tests in `PayinChannelIT`: one passed even if every change reached every
channel, and the other hung if an order of another merchant was accepted. Both are fixed, and fail when the fault
is injected. In the browser, the detail followed the simulator with one request per change and none while idle;
with the BFF stopped it kept the data and polled; and leaving it closed the channel. The warning that the data may
be outdated is left to T6.

### T6 — States of the views and accessibility

- **Status:** `[x]`
- **Traces to:** 8.1–8.8; design "Frontend" (`loadable.ts`), "Error handling"
- **Depends on:** T2, T3, T4, T5

**Objective:** In every view the merchant knows whether the data is loading, empty, failed or outdated, and can do
everything with the keyboard.

**TDD plan:**

1. **Test (red):**
   - **a. `loadable.spec.ts`:** loading before the first response; data; an error without data, and its retry;
     the same query fails: it keeps the data and marks them as outdated, until the next success; another query
     fails: the previous data are gone; after an error, the next query still works.
   - **b. Each view.** In the specs of the four pages:
     - loading, and the error with its retry. In the list, the wait for the catalog counts as loading. In the
       detail, a 404 still shows "No encontramos esta orden.", without a retry;
     - the list without filters says "Aún no tienes órdenes de cobro."; with filters, "Ninguna orden coincide con
       los filtros."; the tray, "No hay órdenes en revisión."; an empty page after the first one says "No hay
       más órdenes en esta página.", with the link "Volver a la primera página", which keeps the filters;
     - "Actualizar" that fails keeps the data and shows "No pudimos actualizar. Los datos pueden estar
       desactualizados."; in the detail, the same warning while its requests fail, and it goes away with the
       next success;
     - in the detail, a poll fails and then the channel returns with the version already shown: the warning goes
       away without another request, because the channel has confirmed that the data are current;
     - other filters or another page that fail never leave the previous orders on the screen;
     - the list, the tray and the balances show the `server_time` of the last success, with the clock of the
       device set to another time. A failed update does not change it.
   - **c. Accessibility.** Axe in each state of each view; loading, errors and warnings are announced; retry,
     "Actualizar" and the pagination links work with the keyboard and do not lose the focus.
2. **Implement (green):** `loadable.ts`, used by the list, the tray and the balances in place of their simple
   requests; the detail shows the same states from its store. The tests of T2 and T4 must still pass without
   changing what they assert, including the 400 of the position, which goes to the first page and is not shown as
   an error. Update the README, which says that the console is pending.
3. **Verify:** as above, plus `npm run test:e2e` and `npm --prefix frontend run build`, where each screen has its
   own lazy chunk. In the browser, with the BFF stopped and started again: the states of each view. With the
   keyboard only: every action, with visible focus. At 320 px: no horizontal scroll of the page, and the table
   scrolls in its container with the arrow keys; jsdom cannot prove either.
4. **Close:** `feat(web): show loading, empty, error and outdated states`. With the six tasks `Done`, the next step
   is `/verify-implementation`, which requires it.

**Decision log:**

- Three pieces are not in the design: `load-status.ts` (the messages and the retry), `payins-result.ts` (the result
  shared by the list and the tray) and `keep-focus.ts`.
- When the control with the focus disappears, the focus goes to the heading.
- While other filters or another page are pending, the previous orders stay with "Cargando…". They go if it fails.
- The BFF keeps the sessions in memory, so restarting it leads to the login. The recovery was checked in the browser
  by cutting only its requests.
- If the catalog fails, the asset and network filters have no options and no warning. The requirements do not ask
  for it.

**Outcome:** Done on 2026-12-30, verified by `task-verifier` (PASS), with the texts approved by the user. Every
console view says whether its data are loading, empty, failed or outdated. A failed update keeps the data with a
warning; other filters or another page that fail remove the previous orders. The list, the tray and the balances show
the server time of the last success. The warning of the detail goes away when a request succeeds or the channel
confirms the version shown. 519 frontend tests, 21 of the scripts, and 198 unit and 202 integration tests of the BFF
pass, and the e2e suite passes 6/6; no assertion of T2 or T4 changed. Of 25 faults injected in a copy, 22 were
detected; the other three showed two gaps in the tests, not in the application, and are detected now. In the browser,
with the BFF stopped, the views kept their data with the warning; there were no axe violations, and at 320 px the page
did not scroll sideways and the table scrolled with the arrow keys. Each screen has its own lazy chunk.

---

## Open items

- **Texts without approval.** The design approves the navigation, the reasons and the main messages, but not the
  labels of the filters, the headers of the table, "Siguiente", "Anterior", the retry button, the loading
  message, the label of the last update or the mark of a reverted transaction. Each task proposes its texts to
  the user before closing.
- **Empty page after the first one (decided by the user on 2026-12-30, for T6).** If the orders that followed
  the position stop matching the filters, the page shows "No hay más órdenes en esta página." and a link,
  "Volver a la primera página", that keeps the filters.
