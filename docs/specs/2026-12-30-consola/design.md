# Design — Merchant Console (`consola`)

**Status:** Approved (2026-12-30)
**Date:** 2026-12-30
**Requirements:** ./requirements.md

Only what changes from the previous features.

## Overview

```mermaid
flowchart LR
    apply["ApplyPayinEvent"] -->|1. same transaction| db[("payins, history,<br/>ledger_entries")]
    apply -->|2. after the commit| changes["PayinChanges (SSE)"]
    changes -->|version| store["PayinDetailStore"]
    store -->|asks again| detail["GET /api/payins/{payin_id}"]
    list["List and tray"] --> payins["GET /api/payins"]
    balances["Balances"] --> bal["GET /api/balances"]
    detail & payins & bal --> queries["ConsoleQueries"] --> db
```

## Contract

All routes need the session; without it, 401. `contracts/openapi.yaml` changes first.

| Route | Returns |
|---|---|
| `GET /api/payins` | `PayinPage`: `items`, `next_after`, `previous_before`, `server_time` |
| `GET /api/payins/{payin_id}` | `PayinDetail`, or 404 `PAYIN_NOT_FOUND` |
| `GET /api/payins/{payin_id}/events` | `text/event-stream`, or 404 |
| `GET /api/balances` | `balances[]` (`asset`, `amount`, `decimals`) and `server_time` |

- **Query of the list:** `status`, `asset`, `network`, `created_from` (included), `created_to` (excluded),
  `q`, and `after` or `before`, never both. An invalid one gives 400 `VALIDATION_ERROR` (3.8).
- **`q` is always valid text:** it is compared with `lower(id::text)`, never converted to `uuid`, so "abc"
  gives an empty list and not a 500. `payin_id` and `tx_hash` ignore case; `client_order_id` and the
  reference do not. The hash is searched with `EXISTS`, because a join would repeat an order with several
  transactions (3.2).
- **`PayinSummary`:** `payin_id`, `client_order_id`, `amount`, `decimals`, `asset`, `network`, `status`,
  `hold_reason`, `confirmations`, `required_confirmations`, `created_at`.
- **`PayinDetail`:** the summary plus `version`, `reference`, `payment_url`, `deposit_address`,
  `expires_at`, `history[]` (`status`, `changed_at`) and `transactions[]` (`tx_hash`, `block`,
  `from_address`, `amount`, `confirmations`, `reverted`, `explorer_url`). No payer field and no
  `description`, which is free text and could hold personal data (4.6).
- **Channel messages** (`contracts/events.md`): `change`, with `id` and `data: {"version":7}`, when it opens
  and after each change; and the same `heartbeat` as the payment channel.

## BFF

```sql
ledger_entries (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  payin_id uuid NOT NULL REFERENCES payins(id),
  merchant_id text NOT NULL, asset text NOT NULL, network text NOT NULL,
  type text NOT NULL CHECK (type IN ('CREDIT', 'REVERSAL')),
  amount numeric(78,0) NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL,
  UNIQUE (payin_id, type))                                   -- 1.4
INDEX payins (merchant_id, created_at DESC, id DESC)
```

- **Ledger:** the domain decides the movement by comparing the order before and after the event:
  to `SETTLED`, a credit; from `SETTLED` to `ON_HOLD`, a reversal. `ApplyPayinEventService` stores it
  through the `Ledger` output port in the existing transaction (1.3).
- **Balance:** SQL adds per asset. That is only correct if all its networks have the same decimals, so
  `AssetCatalog` checks it when it is built and the BFF does not start otherwise (1.7). No scaling.
- **`ConsoleQueries`:** output port for reading, apart from `PayinRepository`, which stays for changes.
  Every method receives the `merchant_id` of the session (7.2).
- **Pagination by position, not by number:** `after=<payin_id>` asks for what follows that order:
  `(created_at, id) < (that order)`. New orders do not move the following pages, as `OFFSET` would (2.4).
  It reads 21 rows to know whether there is another page. `before` reads in the opposite direction and
  reverses the rows.
- **The position is looked up only by id and merchant, without the filters:** that order may have changed
  its state since the previous page. If it does not exist, is malformed or belongs to another merchant: 400
  `VALIDATION_ERROR` with the field `after` or `before`, and the page removes it from the URL (2.7).
- **`PayinChanges`:** output port `publish(UUID payinId, int version)`, called after the commit next to
  `PaymentUpdates`. The code that keeps the open channels is extracted from `SsePaymentUpdates` and shared. **This
  extraction, and the one of `PaymentChannel`, belong to the real-time task, not before.**

## Frontend

| Piece | Responsibility |
|---|---|
| `features/console/console.layout.ts` | Navigation, "Cerrar sesión" (moved from the form page), `<router-outlet>`, focus on the heading (7.4) |
| `payins.page.ts`, `exceptions.page.ts`, `balances.page.ts`, `payin-detail.page.ts` | One screen each, loaded on demand |
| `payins-table.ts` | Table shared by the list and the tray. It scrolls sideways inside a container with `tabindex="0"`, `role="region"` and a label. No cards |
| `payin-filters.ts` | Form of the filters, without requests |
| `payin-query.ts` | Pure functions between the URL and the API query, including days to instants |
| `loadable.ts` | Turns requests into one signal: loading, data, error, and outdated (8.1–8.5) |
| `payin-detail.store.ts` | Detail in real time |
| `data-access/realtime/event-channel.ts` | Connection, silence limit and retries, extracted from `PaymentChannel`; both channels use it |

- **Routes:** `/payins`, `/payins/new`, `/payins/:id`, `/exceptions`, `/balances`, as children of the layout
  with `sessionGuard`. After the login the form still opens (criterion 1.1 of feature 1).
- **The URL is the state of the list:** the filters navigate, and the page reads the URL and asks. A new
  query cancels the previous one (`switchMap`), so a late response never replaces a newer one.
- **Days:** the URL keeps `from=2026-12-30&to=2026-12-30`. `created_from` is the local start of `from`;
  `created_to`, the local start of the day after `to`. `new Date(year, month, day + 1)` also handles the
  days of 23 or 25 hours.
- **Detail:** first request, then the channel. A higher version asks again; `'down'` polls every 3
  seconds. If the request after a change fails, it polls until one succeeds, so the change is not lost.

**New texts, approved on 2026-12-30**

| Where | Text |
|---|---|
| Navigation | "Órdenes", "Nueva orden", "En revisión", "Saldos" |
| Hold reasons for the merchant | "Pago insuficiente", "Pago en exceso", "Pago tardío", "Pago revertido" |
| No orders | "Aún no tienes órdenes de cobro." |
| No matches | "Ninguna orden coincide con los filtros." |
| Empty tray | "No hay órdenes en revisión." |
| Outdated | "No pudimos actualizar. Los datos pueden estar desactualizados." |
| Not found | "No encontramos esta orden." |
| Dates | "La fecha inicial no puede ser posterior a la final." |

## Error handling

| Condition | Handling | Criterion |
|---|---|---|
| 401 | Existing interceptor: login | 7.1 |
| 400 in a filter | Error with retry; the URL parser avoids it | 3.7, 3.8, 8.3 |
| 400 in `after` or `before` | First page with the same filters | 2.7 |
| Asset with different decimals | The BFF does not start; the message names the asset | 1.7 |
| 404 in the detail | "Not found" message; stop the channel and the requests | 4.7 |
| Same query fails | Keep the data and warn | 8.4 |
| Another query fails | Remove the previous rows and show the error | 8.5 |
| Ledger entry fails | The whole change is rolled back | 1.3 |

## Testing strategy

- **BFF, against PostgreSQL:** credit, reversal, rollback, balances, every filter, limits of the dates,
  equal creation dates across pages, an order created between two pages, another merchant, and a detail
  response without payer data. Search of "abc" gives an empty list; a hash in capitals finds its order; an
  order with two transactions appears once. With a filter by state, the order that marks the position
  changes its state between two pages, with `after` and with `before`. A catalog with different decimals
  stops the start. Channel over real HTTP.
- **Frontend (Vitest):** URL parser, with an order created at 8 pm in Bogotá (`2026-12-31T01:00:00Z`)
  inside `2026-12-30`; each state of each view; detail with a version that is repeated, a lost channel and
  a failed request; axe in every view.
- **Regression:** the e2e suite of feature 1, because the form moves inside the layout.
- **End:** `/verify-implementation`.

## Decisions

- **Position instead of page numbers:** no page repeats orders, at the cost of having no total and no
  jump to a page.
- **The channel sends only the version:** one source for the detail, at the cost of one more request.
- **The reversal is an entry, not a deletion:** the balance can always be explained.

## Local database

The ledger does not know the orders settled before it existed. When that task closes, the local database
is recreated with `docker compose down -v`. Authorized by the user on 2026-12-30.

## Planning constraints

Set by the user on 2026-12-30; they prevail over the usual size of a task. The delivery is that same day.

- **Six tasks at most, in this order.** Do not split them: a task may have several red-green cycles.
  1. Contract and ledger, with `GET /api/balances` and the recreation of the local database
  2. List with filters, with the layout of the console
  3. Order detail, without real time
  4. Exceptions tray and balances screen
  5. Real time of the detail, with the extraction of the shared channel
  6. Loading, empty, error and outdated states, and accessibility
- Every adjustment of the user that is in these documents has its named test in the task that implements it.
- The user makes every commit and approves the start of each task.
