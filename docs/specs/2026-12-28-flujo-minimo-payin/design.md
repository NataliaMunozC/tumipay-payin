# Design — Minimal Pay-in Flow (`flujo-minimo-payin`)

**Status:** Approved (2026-12-28)
**Date:** 2026-12-28
**Requirements:** ./requirements.md

## Overview

An Angular application and a Spring Boot BFF share one contract, `contracts/openapi.yaml`. The BFF
owns every order state and stores it in PostgreSQL. The payment page reads the state by polling. A
simulator, present only in the `dev` profile, moves an order one step at a time.

Design goals:

- **Exact amounts:** strings on the wire, `bigint` in TypeScript, `BigInteger` in Java.
- **One order per intent:** guaranteed by a database constraint, not by the browser.
- **No inferred state:** the browser renders the last authorized response.
- **Replaceable edges:** SSE (feature 2) and a real Pay-in service can be added without changing the
  domain.

## Architecture

```mermaid
flowchart LR
    subgraph web["Angular (localhost:4200)"]
        pages["Pages"] --> stores["Services with Signals"] --> client["Generated API client"]
    end
    client -->|"/api through dev proxy"| rest
    subgraph bff["Spring Boot (localhost:8080)"]
        rest["REST adapter"] --> app["Application: use cases"]
        sim["Simulator adapter (dev)"] --> app
        app --> domain["Domain: Payin"]
        app -->|port| pg["PostgreSQL adapter"]
    end
    pg --> db[("PostgreSQL 18")]
```

Dependencies point inwards: `infrastructure` → `application` → `domain`. The domain has no Spring
imports. The dev proxy gives the browser a single origin, so no CORS configuration exists.

### Repository layout

```
contracts/openapi.yaml
frontend/src/app/
  core/          interceptors, error handler, session service and guard
  data-access/   generated client (api/) and services that expose signals
  features/      login/, create-payin/, payment/
  shared/        money/, ui/ (shared components with their stories)
frontend/src/styles/tokens.css
bff/src/main/java/.../payin/
  domain/          Payin, PayinStatus, PayinEvent, Amount
  application/     use cases and ports
  infrastructure/  rest/, persistence/, security/, simulator/, config/
scripts/simulate-payin.mjs   walks an order to SETTLED
docker-compose.yml           PostgreSQL only
```

### Versions and toolchain

| Item | Version | Reason |
|---|---|---|
| Node.js | 24.15 or later | Required by the `engines` field of Angular 22.3 |
| TypeScript | 6.0.x | Angular 22.3 accepts `>=6.0 <6.1`; TypeScript 7 is not supported |
| Spring Boot | 4.1.4 | Latest 4.1 release |
| Java | 21 | Project stack; Maven comes from the wrapper (`mvnw`) |
| PostgreSQL | 18 | Includes `uuidv7()` |

### Added dependencies (approved)

| Dependency | Use | Without it |
|---|---|---|
| `ng-openapi-gen` | Generates TypeScript types and services from the contract | OpenAPI Generator, which also needs Java |
| `@fontsource/poppins` | Serves the interface font of `docs/design-system.md` from the application | Loading it from an external server |
| `spring-boot-starter-opentelemetry` | Reads `traceparent` and puts the trace id in logs | Hand-written parsing and logging context |

Spring Security is already approved. `axe-core` and `jsdom` support the approved test stack.

## Components and interfaces

### API contract

- **Responsibility:** single definition of requests, responses and error codes.
- **Traces to:** 1.1–1.6, 2.2, 5.1–5.8, 5.13, 6.2–6.4, 9.1, 9.12, 10.1.

| Operation | Success | Errors |
|---|---|---|
| `POST /api/session` | 204 | 403 |
| `GET /api/session` | 200 `{ merchant_name }` | 401 |
| `DELETE /api/session` | 204 | 401, 403 |
| `GET /api/assets` | 200 catalog | 401 |
| `POST /api/payins` | 201 created, 200 repeated | 400, 401, 403, 409 |
| `GET /api/pay/{token}` | 200 payment view | 404 |
| `POST /api/simulator/payins/{payin_id}/events` | 200 `{ status, version, confirmations }` | 400, 404, 409 |

`POST /api/payins` returns `{ payin_id, payment_url, status }`. Only the merchant receives
`payin_id`; the payment view never includes it (6.4).

Every operation can also return 500 `INTERNAL_ERROR`. `GET /api/session` also delivers the
`XSRF-TOKEN` cookie, so the login request can carry the token. The simulator endpoint is exempt from
XSRF because scripts call it; it does not exist outside the `dev` profile.

### Domain (`Payin`)

- **Responsibility:** states, valid transitions and versioning.
- **Traces to:** 9.3–9.10.

```java
public enum PayinStatus {
  CREATED, AWAITING_PAYMENT, DETECTED, CONFIRMED, SETTLED, EXPIRED, ON_HOLD, FAILED
}

public sealed interface PayinEvent {
  record AddressAssigned(String address) implements PayinEvent {}
  record PaymentDetected(String txHash, long block, String from, BigInteger amount)
      implements PayinEvent {}
  record ConfirmationsAdded(int count) implements PayinEvent {}
  record Settled() implements PayinEvent {}
}

// Returns a new Payin with version + 1, or throws InvalidTransitionException.
public Payin apply(PayinEvent event, Instant now);
```

One event increases the version by one, even when it adds confirmations and changes the state.
Confirmations are capped at the required number.

### Application (use cases and ports)

- **Responsibility:** orchestrates the domain inside a transaction.
- **Traces to:** 2.2, 5.1–5.8, 6.1, 6.2, 9.1, 9.11.

```java
// Input ports
interface CreatePayin       { CreateResult create(String merchantId, String idempotencyKey, CreatePayinCommand command); }
interface GetPaymentView    { PaymentView byToken(String token); }
interface ApplyPayinEvent   { Payin apply(UUID payinId, PayinEvent event); }
interface ListAssets        { List<Asset> list(); }

// Output ports
interface PayinRepository   { Payin insert(NewPayin payin); Optional<Payin> findByToken(String token);
                              Optional<Payin> findForUpdate(UUID id); void save(Payin payin); }
interface IdempotencyStore  { Optional<StoredRequest> claim(String merchantId, String key, String requestHash);
                              void complete(String merchantId, String key, UUID payinId); }
interface TokenGenerator    { String next(); }
```

`CreatePayinCommand` is validated here, field by field, producing a stable code for each error.
`ApplyPayinEvent` is the door a real Pay-in service would use; today only the simulator calls it.

### REST and security adapters

- **Responsibility:** HTTP mapping, session, XSRF and the error format.
- **Traces to:** 1.2, 1.4–1.6, 6.3–6.6, 10.1, 10.5.
- Session: Spring Security with `HttpSession`. The cookie is `HttpOnly`, `Secure` and
  `SameSite=Lax`. The session id changes at login.
- XSRF: `csrf.spa()`, which matches Angular's `XSRF-TOKEN` cookie and `X-XSRF-TOKEN` header.
- `PaymentView` is its own type, built field by field. Order entities are never serialized.
- Authentication and XSRF rejections use the same error format as controllers.
- Logs and traces record the route template, `/api/pay/{token}`, never the real path. Spring's
  default HTTP observation adds the full path to each trace (`http.url`), so a custom
  `ServerRequestObservationConvention` replaces it with the template. Tomcat access logs stay
  disabled.

### Simulator adapter

- **Responsibility:** turns simulator requests into `PayinEvent`s with generated data.
- **Traces to:** 9.1–9.8.
- Annotated with `@Profile("dev")`, so its route is not registered in other profiles.

```json
{ "type": "ADD_CONFIRMATIONS", "count": 5 }
```

`type` is `ASSIGN_ADDRESS`, `DETECT_PAYMENT`, `ADD_CONFIRMATIONS` or `SETTLE`. `count` is required
only for `ADD_CONFIRMATIONS` and must be 1 or more. Addresses and hashes are random hexadecimal
values, so explorer links open but find no transaction.

### Simulator script (`scripts/simulate-payin.mjs`)

- **Responsibility:** walks an existing order through every step up to `SETTLED`.
- **Traces to:** 9.12, 9.13.
- Plain Node script without dependencies. It needs no session or XSRF token.

```bash
node scripts/simulate-payin.mjs <payin_id> [--delay 4000]
```

It sends `ASSIGN_ADDRESS`, `DETECT_PAYMENT`, `ADD_CONFIRMATIONS` one at a time until the order is
`CONFIRMED`, and `SETTLE`. The default delay of 4 seconds exceeds the polling interval, so the page
shows every step. On an error it prints the code and exits with a non-zero status. The merchant
copies the `payin_id` from the console after creating the order (5.13).

### Money (`shared/money`)

- **Responsibility:** the only place that parses or formats amounts in the browser.
- **Traces to:** 3.1–3.3, 3.5–3.7.

```ts
type AmountErrorCode = 'REQUIRED' | 'INVALID_FORMAT' | 'TOO_MANY_DECIMALS' | 'NOT_POSITIVE';

class AmountError extends Error { readonly code: AmountErrorCode; }

function toMinorUnits(input: string, decimals: number): bigint;           // throws AmountError
function formatMinorUnits(amount: bigint, decimals: number, locale?: string): string; // "1,250.50"
function toPlainAmount(amount: bigint, decimals: number): string;         // "1250.50", for copying
```

All three work on strings and `bigint`. An amount is never converted to `number`, not even to format
it: `formatMinorUnits` splits the `bigint`, formats the integer part with `Intl.NumberFormat` (which
accepts `bigint`), and appends the decimals as text. `Intl` provides the decimal separator of the
locale. The default locale is `es-419` (`1,250.50`); `es-CO` gives `1.250,50`. `toPlainAmount` ignores
the locale (3.7).

### Frontend services

- **Responsibility:** RxJS receives and transforms; components read readonly signals.
- **Traces to:** 1.1, 1.3, 1.7, 2.3, 2.4, 2.6, 5.9–5.14, 8.1–8.6, 10.3.

```ts
class SessionService {
  readonly merchant: Signal<Merchant | null>;
  login(): Observable<void>;
  logout(): Observable<void>;
}

class CreatePayinStore {
  readonly state: Signal<
    | { kind: 'idle' }
    | { kind: 'submitting' }
    | { kind: 'created'; payinId: string; paymentUrl: string }
    | { kind: 'failed'; error: ApiError }>;
  submit(request: CreatePayinRequest): void;
  reset(): void;
}

class PaymentStore {
  readonly view: Signal<PaymentView | null>;
  readonly stale: Signal<boolean>;
  readonly notFound: Signal<boolean>;
  watch(token: string): void;
}
```

- `CreatePayinStore` uses `exhaustMap`. It keeps the key together with the serialized request: same
  request, same key; different request, new key.
- `PaymentStore` uses `timer(0, 3000)` with `exhaustMap`, so slow responses never overlap. It ends on
  `SETTLED`, `FAILED`, a 404 or destruction of the page.
- In both stores `catchError` goes inside `exhaustMap`, on the request itself. An error then becomes a
  value and the outer flow stays alive: the merchant can retry and polling continues. Outside, the
  first error would end the flow.
- `SessionService` keeps the merchant only in memory; nothing is written to `localStorage` (1.7).
- Stores are provided by their page, so they are destroyed with it.

```ts
this.submit$.pipe(
  exhaustMap(request => this.api.create(request).pipe(
    map(toCreated),
    catchError((error: ApiError) => of({ kind: 'failed' as const, error })),
    startWith({ kind: 'submitting' as const }),
  )),
  takeUntilDestroyed(),
).subscribe(state => this._state.set(state));
```

### HTTP interceptor and error handler

- **Responsibility:** tracing and safe error recording.
- **Traces to:** 1.4, 10.2, 10.4, 10.6, 10.7.
- `traceInterceptor` adds `traceparent: 00-<32 hex>-<16 hex>-01` with values from
  `crypto.getRandomValues`.
- `errorInterceptor` turns HTTP failures into `ApiError { code, traceId, fieldErrors }`. A 401 opens
  the login page.
- `AppErrorHandler` records error name, code, trace id and route pattern to the console as JSON. It
  removes URLs, because the payment URL contains the token. It never records form values.
- A single map translates error codes to Spanish. Unknown codes use the generic message.

### Shared components (`shared/ui`)

- **Traces to:** 3.5–3.7, 7.2, 7.3, 7.5, 7.9, 7.11, 11.3–11.5, 12.1–12.4.

| Component | Inputs | Notes |
|---|---|---|
| `amount-display` | `amount: bigint`, `decimals`, `asset`, `locale = 'es-419'`, `copyable` | Copies the plain amount; stories in `es-419` and `es-CO` |
| `status-badge` | `status` | Icon, text and color from one protected map |
| `address-display` | `value`, `label`, `explorerUrl?`, `navigable`, `truncate` | The deposit address is never truncated. `navigable` makes the value itself a link; only the payment link uses it |
| `confirmation-progress` | `current`, `required` | Adapted message when `required` is 1 |

A `Record<PayinStatus, StatusPresentation>` makes the compiler fail when a state has no
representation. Colors live in `tokens.css`, taken from `docs/design-system.md`; labels, icons and
messages come from `docs/diagramas.md`.

### Pages

- **Traces to:** 1.1, 1.3, 4.1–4.11, 5.12–5.14, 6.2, 6.3, 7.1–7.10, 7.12, 11.1–11.6.

| Route | Component | Access |
|---|---|---|
| `/login` | `LoginPage` | Public |
| `/payins/new` | `CreatePayinPage`, reactive form | Session guard |
| `/pay/:token` | `PaymentPage` | Public |

The payment page always shows, as visible text, "Entorno de prueba: la transacción es simulada. No
envíes fondos reales." It cannot be dismissed. While an address is shown, the notice sits next to it.

After creating an order, `CreatePayinPage` shows the payment link and the `payin_id`, each with a copy
button, and a "Crear otra orden" button that returns to an empty form (5.14).

All routes use `loadComponent`. The payment page announces the state through one `aria-live="polite"`
region whose text depends only on `status`, so polling does not repeat it. The page sets
`Referrer-Policy: no-referrer` through the server header and a `<meta name="referrer">` tag.

## Data models

### Payment view

```yaml
PaymentView:
  required: [reference, status, version, amount, asset, decimals, network,
             confirmations, required_confirmations, server_time]
  properties:
    reference: { type: string }
    status: { $ref: '#/components/schemas/PayinStatus' }
    version: { type: integer }
    amount: { type: string, pattern: '^[1-9][0-9]*$' }
    asset: { type: string }
    decimals: { type: integer }
    network: { type: string }
    deposit_address: { type: string, nullable: true }
    address_memo: { type: string, nullable: true }
    confirmations: { type: integer }
    required_confirmations: { type: integer }
    tx_hash: { type: string, nullable: true }
    explorer_url: { type: string, nullable: true }
    expires_at: { type: string, format: date-time, nullable: true }
    server_time: { type: string, format: date-time }
```

The contract already includes what feature 2 needs, so that feature does not have to change these
fields: `version`, `server_time`, `expires_at` and the optional `address_memo`. In this feature
`address_memo` is always empty, because ETHEREUM and POLYGON do not use it.

`expires_at` is empty while the order is `CREATED`, because the period starts when the address is
assigned (9.4).

### Creation request

`client_order_id`, `amount` (minor units), `asset`, `network`, `country_code`, `payer`
(`document_type`, `document_number`, `name`, `email`), and the optional `description`,
`expiration_minutes`, `webhook_url` and `source_wallet_address`.

The browser enforces the decimal limit during conversion. The BFF receives an integer string, so it
rejects any amount that contains a decimal point.

### Error

```yaml
Error:
  required: [code, trace_id]
  properties:
    code: { type: string }
    trace_id: { type: string }
    field_errors:
      type: array
      items: { required: [field, code], properties: { field: { type: string }, code: { type: string } } }
```

### PostgreSQL schema

```sql
CREATE TABLE IF NOT EXISTS payins (
  id                     uuid PRIMARY KEY DEFAULT uuidv7(),
  merchant_id            text NOT NULL,
  client_order_id        varchar(64) NOT NULL,
  reference              text NOT NULL UNIQUE,
  link_token             text NOT NULL UNIQUE,
  status                 text NOT NULL,
  version                integer NOT NULL,
  amount                 numeric(78,0) NOT NULL CHECK (amount > 0),
  asset                  text NOT NULL,
  network                text NOT NULL,
  country_code           char(2) NOT NULL,
  payer_document_type    text NOT NULL,
  payer_document_number  text NOT NULL,
  payer_name             text NOT NULL,
  payer_email            text NOT NULL,
  description            text,
  expiration_minutes     integer NOT NULL,
  webhook_url            text,
  source_wallet_address  text,
  deposit_address        text,
  expires_at             timestamptz,
  created_at             timestamptz NOT NULL,
  UNIQUE (merchant_id, client_order_id)
);

CREATE TABLE IF NOT EXISTS payin_status_history (
  payin_id    uuid NOT NULL REFERENCES payins(id),
  version     integer NOT NULL,
  status      text NOT NULL,
  changed_at  timestamptz NOT NULL,
  PRIMARY KEY (payin_id, version)
);

CREATE TABLE IF NOT EXISTS transactions (
  payin_id       uuid NOT NULL REFERENCES payins(id),
  tx_hash        text NOT NULL,
  block_number   bigint NOT NULL,
  from_address   text NOT NULL,
  amount         numeric(78,0) NOT NULL,
  confirmations  integer NOT NULL,
  PRIMARY KEY (payin_id, tx_hash)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  merchant_id   text NOT NULL,
  key           text NOT NULL,
  request_hash  text NOT NULL,
  payin_id      uuid REFERENCES payins(id),
  PRIMARY KEY (merchant_id, key)
);
```

The schema lives in `schema.sql`. Spring runs it on every start because
`spring.sql.init.mode=always`; by default it would only run on embedded databases. `IF NOT EXISTS`
makes repeated starts safe, but does not alter existing tables: after a schema change, the local
database is recreated with `docker compose down -v`.

The asset catalog is BFF configuration: USDC and USDT with 6
decimals on both networks; 12 confirmations on ETHEREUM and 5 on POLYGON (2.1, 2.5).

### Identifiers

| Identifier | Format | Reason |
|---|---|---|
| `payin_id` | UUIDv7 | Primary key; new values are added at the end of the index |
| Link token | 32 bytes from `SecureRandom`, base64url | Unpredictable; reveals no creation time |
| `reference` | `PAY-` and 10 random characters | Readable; grants no access |
| `Idempotency-Key` | UUIDv4 from `crypto.randomUUID()` | One per creation intent |

## Data flow

### Create an order

1. The form validates its fields and `toMinorUnits("125.50", 6)` returns `125500000n` (3.1, 4.3).
2. `CreatePayinStore` sends the amount as a string with its key (3.4); further clicks are ignored (5.9).
3. The BFF checks session and XSRF, then validates every field (1.4, 1.5, 5.2).
4. In one transaction, `INSERT … ON CONFLICT DO NOTHING` claims the key:
   - **Claimed:** insert the order and its history, link the key, return 201 (5.1).
   - **Not claimed, same hash:** return the stored order with 200 (5.5).
   - **Not claimed, different hash:** return 409 `IDEMPOTENCY_KEY_REUSED` (5.6).
5. The page shows the payment link (5.12).

If two identical requests arrive together, PostgreSQL makes the second insert wait for the first
transaction. It then finds the key taken and returns the same order (5.7). If the transaction fails,
the key is rolled back too, so the merchant can retry with it.

### Follow a payment

1. `PaymentStore.watch(token)` requests the view immediately and then every 3 seconds (8.1).
2. A simulator event locks the order row, applies the domain transition and stores the new version
   and history in one transaction (9.10, 9.11).
3. The next poll returns a higher version; the store replaces the view and the page announces the
   state (8.4, 11.3).
4. At `SETTLED`, polling stops and the summary is shown (7.7, 8.2).

## Error handling

| Condition | Handling | Related requirement |
|---|---|---|
| Invalid field in the browser | Message through `aria-describedby`; focus on the first one | 4.3, 4.9 |
| Invalid field in the BFF | 400; `field_errors` mapped to form controls | 5.3 |
| Missing `Idempotency-Key` | 400 `VALIDATION_ERROR` | 5.4 |
| Key reused with other data | 409; "Revisa los datos y vuelve a enviar" | 5.6 |
| Repeated `client_order_id` | 409; message on that field | 5.8 |
| Missing or expired session | 401; login page | 1.3, 1.4 |
| Invalid XSRF token | 403; "Recarga la página e intenta de nuevo" | 1.5 |
| Unknown link token | 404; "Este enlace no es válido"; polling stops | 6.3 |
| Network failure or 500 on creation | Data kept; retry with the same key | 5.10, 10.3 |
| Failed poll | Last state kept, with an outdated-data warning | 8.5, 8.6 |
| Catalog unavailable | Error with retry; submit disabled | 2.6 |
| Event not valid for the state | 409 `INVALID_TRANSITION`; order unchanged | 9.9 |
| Unhandled browser error | Global handler, without personal data or token | 10.6, 10.7 |

## Testing strategy

Every behavior starts with a failing test. Test names include the criterion they verify, for example
`[3.2] rejects more decimals than allowed`.

- **Frontend unit (Vitest):** money functions with 6, 7 and 18 decimals, including the table in
  `docs/CONTEXTO.md`; formatting an 18-decimal amount beyond the safe range of `number`, digit by
  digit, in `es-419` and `es-CO`; a failed creation followed by a successful retry; polling,
  versions and stale warning with fake timers; double submit and key reuse; error translation; error handler redaction.
- **Frontend components (Angular Testing Library and axe):** the 8 states, each payment page state,
  form errors and focus, and the live region. axe in jsdom cannot check color contrast.
- **BFF unit (JUnit, Mockito):** every valid and invalid transition, confirmation cap, versioning and
  field validation.
- **BFF integration (Testcontainers, PostgreSQL 18):** simultaneous requests with one key, repeated
  and conflicting requests, cookie attributes, 401 and 403 responses, trace id in errors, and absence
  of the simulator without the `dev` profile.
- **Token privacy (6.5):** an integration test requests a payment with a known token, valid and
  unknown, captures log output and exported spans, and checks that the token is absent and the
  template `/api/pay/{token}` is present.
- **Schema:** an integration test runs `schema.sql` twice on the same database without errors.
- **Script (9.13):** the end-to-end happy path runs the script to reach `SETTLED`.
- **Contract:** integration tests compare the response fields with `openapi.yaml`. The payment view
  test compares the exact field set, so a leaked field fails the build (6.4).
- **End to end (Playwright):** the 3 cases planned by `/plan-test-cases`, with axe on real pages
  (contrast included) and a 320 px viewport.
- **Storybook:** stories for every variant; the build must pass.

## Design decisions and trade-offs

- **Decision:** the idempotency guarantee is a primary key in PostgreSQL. — **Rationale:** it holds
  under concurrency. — **Alternative considered:** checking before inserting, which lets two
  simultaneous requests through.
- **Decision:** `JdbcClient` with explicit SQL. — **Rationale:** the locking and idempotency
  statements stay visible, and there are only four tables. — **Alternative considered:** JPA with
  Hibernate, which adds mapping concepts and an extra dependency.
- **Decision:** PostgreSQL generates UUIDv7. — **Rationale:** Java 21 has no built-in generator. —
  **Alternative considered:** a library, which adds a dependency for one function.
- **Decision:** `schema.sql` without a migration tool. — **Rationale:** there is one schema version
  and no production data. — **Alternative considered:** Flyway, the right choice for a system that
  evolves in production. The README declares it.
- **Decision:** the link token is stored in plain text. — **Rationale:** a repeated request must
  return the same link (5.5). — **Trade-off:** a database leak exposes links, which are read-only and
  show no personal data.
- **Decision:** sessions live in BFF memory. — **Rationale:** there is one instance and a simulated
  login. — **Trade-off:** restarting the BFF closes the session.
- **Decision:** the simulator is an adapter that calls the `ApplyPayinEvent` port. — **Rationale:** a
  real service can replace it without touching the domain. — **Alternative considered:** changing
  states directly in the database, which skips the transition rules.
- **Decision:** `Secure` cookies also on `http://localhost`. — **Rationale:** the same configuration
  everywhere. — **Trade-off:** Safari may reject them; the README recommends Chrome or Firefox.
