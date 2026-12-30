# Tasks — Minimal Pay-in Flow (`flujo-minimo-payin`)

**Status:** Approved (2026-12-28)
**Date:** 2026-12-28
**Requirements:** ./requirements.md
**Design:** ./design.md

## Purpose

This document breaks the approved design into an ordered list of implementation tasks and doubles as
the execution log. Each task traces back to the design and requirements, and records the decisions
made while implementing it, so this file becomes the durable record of *why* the code ended up the
way it did, not just *what* was built.

The order aims for a working path as early as possible:

- **Checkpoint A (after T11):** an order goes from creation to `SETTLED` through the API and script.
- **Checkpoint B (after T19):** the merchant creates an order in the browser and copies its link.
- **Checkpoint C (after T24b):** the payer follows that order to `SETTLED` in the browser.
- **T25–T27 and T29 (after feature 2):** announcements, log privacy, error recording and the e2e setup.

## Preconditions

Not tasks. The developer completes them before T1; versions come from `design.md`.

- [x] Working copy moved out of OneDrive, because of `node_modules` and build output (confirmed on
      2026-12-28).
- [x] Node.js 24.15 or later in the 24.x line (24.15.0 confirmed on 2026-12-28).
- [x] JDK 21 installed, with `java -version` working in a new terminal (Temurin 21.0.13.1 confirmed on
      2026-12-28). Maven is not needed; the wrapper provides it.
- [x] Docker running, for PostgreSQL and Testcontainers (confirmed on 2026-12-28).

## Process changes (approved 2026-12-28)

Approved by the user before T1. They change order and verification only; no acceptance criterion and no
planned test changes.

| # | Change | Reason |
|---|---|---|
| 1 | Order: T1, T2, T3, then T4 to T11 (Checkpoint A). T2b moves to just before T18. | T18 is the first task that needs Storybook, and nothing before Checkpoint A does. |
| 2 | T25, T26, T27 and T29 run after feature 2 and close before the console starts. They remain mandatory. | The working flow and the hard cases of feature 2 come first, given the deadline of 2026-12-30. |
| 3 | `task-verifier` runs per task only for T6, T7, T10, T13 and T22. The others close with `typecheck` and tests, and each checkpoint gets one verification. | Independent review goes where a mistake costs most: idempotency, session, persisted transitions, amounts and polling. |
| 4 | `docs/bitacora.md` gets one short entry per task. | It keeps the record without slowing each close. |

The criteria that stay open because of change 2, and its deadline, are listed in "Open items".

## How to use this document

- Work **one task at a time, in the order of the task overview**. Don't start a task until its
  dependencies are `Done`.
- Follow **TDD**: write the failing test, implement until it passes, then verify.
- Test names start with the criterion they verify, for example
  `[3.2] rejects more decimals than allowed`.
- **Verify** always means `npm run typecheck` && `npm test` from the root, plus the checks listed in
  the task. Frontend tasks also run `npm run lint`.
- As you execute a task, append to its **Decision log** every non-obvious choice, discovery or
  deviation from the design.
- If the code and the spec disagree, stop. Either the code is fixed or the user approves a change to
  the spec; the spec is never adjusted silently.
- **To close a task:**
  1. Run **Verify**. For T6, T7, T10, T13 and T22, also run the `task-verifier` subagent with this
     folder and the task ID, and continue only on PASS. At Checkpoints A, B and C, verify the tasks
     closed since the previous checkpoint.
  2. Fill in the Outcome and mark the task `[x]` here and in the overview.
  3. Add one short entry to `docs/bitacora.md`: what the agent generated, what was corrected, how it
     was validated.
  4. Propose one commit with the message in the task's **Close** step. **The user makes every
     commit.** Agents never commit or push, and messages carry no AI attribution.
- No task writes specs under `e2e/`. After all tasks are `Done`, `/verify-implementation` runs the
  e2e loop, where `generate-tests` writes them.

## Status legend

| Marker | Meaning |
|--------|---------|
| `[ ]`  | Pending — not started |
| `[~]`  | In progress |
| `[x]`  | Done — tests pass, verified |
| `[!]`  | Blocked — see Decision log |

## Task overview

- [x] **T1** — BFF workspace, database schema and root commands
- [x] **T2** — Angular workspace and quality commands
- [x] **T3** — OpenAPI contract and generated client
- [x] **T4** — `Payin` state transitions
- [x] **T5** — Asset catalog and creation validation
- [x] **T6** — Create each order exactly once
- [x] **T7** — Merchant session, XSRF and error format
- [x] **T8** — Catalog and order creation endpoints
- [x] **T9** — Payment view endpoint
- [x] **T10** — Simulator endpoint and persisted transitions
- [x] **T11** — Simulator script
- [x] **T12** — HTTP interceptors and error messages
- [x] **T13** — `toMinorUnits`
- [x] **T14** — Login page, session service and guard
- [x] **T15** — Asset and network selection
- [x] **T16** — Order form fields and validation
- [x] **T17** — `CreatePayinStore`
- [x] **T2b** — Storybook setup
- [x] **T18** — `address-display` and copy action
- [x] **T19** — Order submission, result and BFF errors
- [x] **T20** — Amount formatting and `amount-display`
- [x] **T21** — State tokens and `status-badge`
- [x] **T22** — `PaymentStore` polling
- [x] **T23** — Payment page: link and payment instructions
- [x] **T24a** — `confirmation-progress`
- [x] **T24b** — Payment page: confirmations and outcome states

After feature 2 and before the console:

- [x] **T25** — State announcements and outdated-data warning
- [x] **T26** — Token privacy and trace id in BFF logs
- [x] **T27** — Global error handler
- [x] **T29** — Playwright setup and run instructions

## Requirements coverage

"e2e loop" marks the part that only a real browser can prove. `/verify-implementation` checks it after
all tasks are `Done`; the listed tasks implement it.

| Requirement criterion | Task(s) |
|-----------------------|---------|
| 1.1  | T7 (API), T14 (page) |
| 1.2  | T7 |
| 1.3  | T14 |
| 1.4  | T7, T12 (401 opens the login page) |
| 1.5  | T7 |
| 1.6  | T7 (API), T14 (action) |
| 1.7  | T14 |
| 2.1  | T5 |
| 2.2  | T8 (API), T15 (form) |
| 2.3  | T15 |
| 2.4  | T15 |
| 2.5  | T5 |
| 2.6  | T15 |
| 3.1  | T13 |
| 3.2  | T5 (BFF), T13, T16 (form) |
| 3.3  | T5 (BFF), T13, T16 (form) |
| 3.4  | T8 (API), T9 (payment view), T16 (request) |
| 3.5  | T20 |
| 3.6  | T20 |
| 3.7  | T20 |
| 4.1  | T5 (BFF), T16 (form) |
| 4.2  | T5 (BFF), T16 (form) |
| 4.3  | T5 (BFF formats), T16 |
| 4.4  | T5 (BFF), T16 (form) |
| 4.5  | T5 (BFF), T16 (form) |
| 4.6  | T5 |
| 4.7  | T5 (BFF), T16 (form) |
| 4.8  | T5 (BFF), T16 (form) |
| 4.9  | T16 |
| 4.10 | T5 (BFF), T16 (form) |
| 4.11 | T5 (BFF), T16 (form) |
| 5.1  | T6, T8 |
| 5.2  | T5, T8 |
| 5.3  | T5, T8, T19 (shown per field) |
| 5.4  | T8 |
| 5.5  | T6, T8 |
| 5.6  | T6, T8 |
| 5.7  | T6 |
| 5.8  | T6, T8, T19 (message) |
| 5.9  | T17, T19 (disabled action) |
| 5.10 | T17 |
| 5.11 | T17 |
| 5.12 | T19 |
| 5.13 | T8 (API), T19 (page) |
| 5.14 | T19 |
| 6.1  | T6 |
| 6.2  | T9 (API), T23 (page) |
| 6.3  | T9 (API), T22, T23 (message) |
| 6.4  | T9 (API), T23 (page) |
| 6.5  | T26 (BFF), T27 (browser) |
| 6.6  | T9 (BFF header), T23 (page) |
| 7.1  | T23 |
| 7.2  | T23 |
| 7.3  | T23 |
| 7.4  | T23 |
| 7.5  | T24a (component), T24b (page) |
| 7.6  | T24b |
| 7.7  | T24b |
| 7.8  | T21, T24b |
| 7.9  | T9 (explorer URL), T18, T24b |
| 7.10 | T24b |
| 7.11 | T21 |
| 7.12 | T23, T24b |
| 8.1  | T22 |
| 8.2  | T22 |
| 8.3  | T22 |
| 8.4  | T22 |
| 8.5  | T22, T25 (warning) |
| 8.6  | T22, T25 (warning) |
| 9.1  | T10 |
| 9.2  | T10 |
| 9.3  | T4, T10 |
| 9.4  | T4, T10 |
| 9.5  | T4, T10 |
| 9.6  | T4, T10 |
| 9.7  | T4, T10 |
| 9.8  | T4, T10 |
| 9.9  | T4, T10 |
| 9.10 | T4, T10 |
| 9.11 | T6 (initial entry), T10 |
| 9.12 | T10 |
| 9.13 | T11; e2e loop: the happy path runs the script against the real application |
| 10.1 | T7 |
| 10.2 | T12, T19 (shown on the form) |
| 10.3 | T17, T19 |
| 10.4 | T12 |
| 10.5 | T26 |
| 10.6 | T27 |
| 10.7 | T26 (BFF), T27 (browser) |
| 11.1 | T14, T16, T19, T23; e2e loop: keyboard use and visible focus in a real browser |
| 11.2 | T14, T16, T19, T23, T24b (axe in jsdom), T21 (contrast of state colors); e2e loop: axe on real pages, contrast included |
| 11.3 | T25 |
| 11.4 | T25 |
| 11.5 | T18, T20 |
| 11.6 | T23, T24b; e2e loop: 320 px viewport |
| 12.1 | T18, T20, T21, T24a |
| 12.2 | T2b (setup), T18, T20, T21, T24a |
| 12.3 | T21 |
| 12.4 | T24a |

---

## Tasks

### T1 — BFF workspace, database schema and root commands

- **Status:** `[x]`
- **Traces to:** no criterion directly; design "Repository layout", "Versions and toolchain",
  "PostgreSQL schema", and the "Schema" item of the testing strategy
- **Depends on:** none

**Objective:** The BFF starts against PostgreSQL 18 with its schema applied, and root npm commands
build and test it on Windows and Unix.

**TDD plan:**

1. **Test (red):** `SchemaIT` (Testcontainers, `postgres:18`) — `schema runs twice without errors`:
   starts the application context, runs `schema.sql` again, and asserts that the 4 tables exist.
2. **Implement (green):**
   - `bff/`: Spring Boot 4.1.4, Java 21, Maven wrapper, and the `domain`, `application` and
     `infrastructure` packages. Add only the starters the design needs: web, security, JDBC,
     OpenTelemetry, PostgreSQL driver, and test support with Testcontainers.
   - `schema.sql` as in the design, with `spring.sql.init.mode=always`.
   - `management.otlp.metrics.export.enabled=false`, because the OpenTelemetry starter exports
     metrics by default.
   - `docker-compose.yml` with PostgreSQL only and a `pg_isready` healthcheck. The PostgreSQL 18 image
     keeps its data under `/var/lib/postgresql`, so the volume is mounted there and not at
     `/var/lib/postgresql/data`. Credentials are local development values.
   - Declare `maven-failsafe-plugin` in the BFF `pom.xml`. `mvnw test` skips `*IT` classes; `mvnw
     verify` runs both `*Test` and `*IT`.
   - Root `package.json` with `typecheck` (`mvnw test-compile`) and `test` (`mvnw verify`). A small
     Node launcher picks `mvnw.cmd` or `mvnw`, so the scripts contain no shell-specific syntax.
     `.gitattributes` keeps `mvnw` with LF.
   - Create `docs/bitacora.md`. In `.gitignore`, remove the stray line `los commi` and add
     `storybook-static/`, `test-results/` and `playwright-report/`.
3. **Verify:** `npm run typecheck` && `npm test`. Confirm that the Maven output lists `SchemaIT` as
   run. Manually: `docker compose up -d --wait`, then start the BFF twice against the same database.
4. **Close:** `chore: scaffold bff workspace with postgres schema`

**Decision log:**

- The base package is `com.tumipay.payin`; the design leaves it open.
- `scripts/mvnw.mjs` calls `.\mvnw.cmd` with an explicit path. Without it, `cmd` does not find the
  wrapper when `NoDefaultCurrentDirectoryInExePath` is set, as on this machine.
- The Spring Initializr template adds a Grafana test container with the OpenTelemetry starter. It was
  removed, because this feature has no collector.
- PostgreSQL is published only on `127.0.0.1`.
- `SchemaIT` checks the tables before running `schema.sql` again, so it also proves that the
  application start creates them.
- `bff/mvnw` needs the executable bit for Unix. Windows does not record it, so it is set when adding
  the file: `git add --chmod=+x bff/mvnw`.

**Outcome:** Done on 2026-12-28. `SchemaIT` failed without `schema.sql` and passes with it.
`npm run typecheck` and `npm test` pass, and Maven lists `SchemaIT` as run (1 test). The BFF started
twice against the same Docker Compose database, with its 4 tables and no errors. Not checked on Unix.

### T2 — Angular workspace and quality commands

- **Status:** `[x]`
- **Traces to:** no criterion directly; design "Repository layout", "Versions and toolchain",
  "Architecture" (dev proxy); `docs/design-system.md`
- **Depends on:** T1

**Objective:** A strict, zoneless Angular application runs behind the dev proxy, and the root commands
type-check, test and lint it.

**TDD plan:**

1. **Test (red):** `app.spec.ts` — `renders the routed page inside a main landmark without axe
   violations`: renders `App` with a test route through Angular Testing Library.
2. **Implement (green):**
   - `frontend/`: Angular 22.3, TypeScript 6.0.x, standalone, zoneless, `strict` and
     `strictTemplates`, with the folders in the design.
   - Vitest with Angular Testing Library and jsdom, plus an `expectNoAxeViolations` test helper on
     `axe-core`.
   - Tailwind CSS reading its theme from `src/styles/tokens.css`. Install `@fontsource/poppins`, and
     add the brand, `text-muted`, typography and shape tokens of `docs/design-system.md`, with a
     global visible focus style in `brand-600`. State colors arrive in T21.
   - ESLint with the angular-eslint template accessibility rules.
   - A proxy from `/api` to `localhost:8080`, `lang="es"` in `index.html`, and
     `Referrer-Policy: no-referrer` in the dev server headers.
   - Extend the root `typecheck` (`ngc --noEmit` on the application and spec configurations) and
     `test`, and add `lint`.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`. Break a template binding on
   purpose, confirm that `typecheck` fails, and restore it.
4. **Close:** `chore: scaffold angular workspace with quality commands`

**Decision log:**

- `strict` and `strictTemplates` are written explicitly, because the CLI template omits both.
- `tokens.css` removes Tailwind's own palette (`--color-*: initial`), so a class such as `bg-red-500`
  produces no style. Only `white` and the design system colors exist.
- `text-muted` is declared as `--text-color-muted`, which gives the utility `text-muted`.
- Poppins is loaded in weights 400, 500 and 600 from `angular.json`.
- axe runs without its contrast rule in jsdom, which cannot measure it.
- Root scripts are also split by part (`typecheck:web`, `typecheck:bff`, `test:web`, `test:bff`).
- Prettier, which the CLI adds, was removed: it is not in the approved stack.
- Empty folders of the design hold a `.gitkeep` until their first file arrives.
- The CLI template already registers `provideBrowserGlobalErrorListeners()`; T27 relies on it.

**Outcome:** Done on 2026-12-28. The `App` test failed with the CLI sample page and passes now.
`typecheck`, `test` and `lint` pass for both parts, and the production build works. A broken template
binding made `typecheck` fail, and an image without `alt` made `lint` fail. The dev server sent
`Referrer-Policy: no-referrer` and its proxy reached the BFF (401). The favicon is still the CLI one.

### T3 — OpenAPI contract and generated client

- **Status:** `[x]`
- **Traces to:** no criterion proven here; defines the interface for 1.1–1.6, 2.2, 5.1–5.8, 5.13,
  6.2–6.4, 9.1, 9.12, 10.1; design "API contract", "Data models"
- **Depends on:** T1, T2

**Objective:** `contracts/openapi.yaml` defines every operation, schema and error code of the feature,
and the TypeScript client is generated from it.

**TDD plan:**

1. **Test (red):** `OpenApiContractTest` (JUnit, reads the YAML) —
   `defines every operation with its status codes` against the table in the design; `payment view has
   exactly the approved fields`; `every property name is snake_case`; `amounts are strings`.
2. **Implement (green):**
   - Write `contracts/openapi.yaml` in OpenAPI 3.0, because the design uses `nullable`: the 7
     operations, `PayinStatus`, `PaymentView`, the creation request and response, the catalog and
     `Error`.
   - List the stable codes in an `ErrorCode` enum: `VALIDATION_ERROR`, `UNAUTHENTICATED`,
     `CSRF_INVALID`, `IDEMPOTENCY_KEY_REUSED`, `DUPLICATE_CLIENT_ORDER_ID`, `PAYIN_NOT_FOUND`,
     `INVALID_TRANSITION` and `INTERNAL_ERROR`. List the per-field codes in `FieldErrorCode`, reusing
     the names of `AmountErrorCode` where they apply. `code` stays a `string` in `Error`, as in the
     design.
   - Fix the amount codes in `FieldErrorCode`: `REQUIRED` for empty; `NOT_POSITIVE` for zero or
     negative; `INVALID_FORMAT` for an exponent, a comma, other text, or a decimal point in the
     minor-unit string sent to the BFF; and `TOO_MANY_DECIMALS`, which only the browser produces.
     `INVALID_FORMAT` also covers a malformed email.
   - Add `ng-openapi-gen` and the root script `api:generate`, with output in
     `frontend/src/app/data-access/api/`. Set `promises: false`, because the stores use Observables,
     and `ignoreUnusedModels: false`, so the two code enums are generated. Declare no `servers`, so
     the client uses relative URLs. The output is committed, excluded from lint and never edited by
     hand.
3. **Verify:** `npm run api:generate` twice gives identical output; `npm run typecheck` && `npm test`.
4. **Close:** `feat(contract): define pay-in api and generate client`

**Decision log:**

- Two codes were added to `FieldErrorCode`, because the plan fixes only the amount codes:
  `OUT_OF_RANGE` (the expiration, or an amount longer than 78 digits) and `UNSUPPORTED_VALUE`
  (well-formed but not offered: asset, network, country or document type).
- Nested fields are reported with a dot, for example `payer.email`.
- `GET /api/assets` returns `{ assets: [...] }` and not a bare array, so fields can be added later.
- A missing `Idempotency-Key` returns `VALIDATION_ERROR` without `field_errors`, because it is a header
  and not a form field.
- The client uses `services: true`, which generates one injectable service per tag. By default the
  generator only creates functions.
- The generated code uses LF on every system, so Windows and Unix produce the same files.

**Outcome:** Done on 2026-12-28. `OpenApiContractTest` failed without the contract, and its 4 tests pass
with it. Two runs of `npm run api:generate` gave identical files. `typecheck`, `test` and `lint` pass.

### T4 — `Payin` state transitions

- **Status:** `[x]`
- **Traces to:** 9.3–9.10 (domain half); design "Domain (`Payin`)"
- **Depends on:** T1

**Objective:** The domain applies each event only from its valid state, producing a new `Payin` with
the next version.

**TDD plan:**

1. **Test (red):** `PayinTest`, plain JUnit without Spring:
   - `[9.3] address assignment moves CREATED to AWAITING_PAYMENT`
   - `[9.4] expiration counts from the assignment time`
   - `[9.5] detection records the transaction and moves to DETECTED`
   - `[9.6] confirmations are capped at the required number`
   - `[9.7] reaching the required confirmations moves to CONFIRMED`
   - `[9.8] settlement moves CONFIRMED to SETTLED`
   - `[9.9] rejects every other state and event pair`, parameterized over the 8 states and 4 events,
     asserting that the original is unchanged
   - `[9.10] each event increases the version by one`, including the confirmation that also changes
     the state
2. **Implement (green):** `PayinStatus`, `PayinEvent`, `Amount` over `BigInteger`, `Payin.apply` and
   `InvalidTransitionException`. No Spring imports.
3. **Verify:** `npm run typecheck` && `npm test`.
4. **Close:** `feat(bff): add payin state transitions`

**Decision log:**

- `Payin` holds only what the transitions use. T6 adds the rest of the order data.
- `requiredConfirmations` is a field of `Payin`. It is not stored in `payins`, so the adapter that
  loads an order takes it from the catalog (T5).
- The observed transfer is a `Transaction` value inside `Payin`, with its confirmations, as in the
  `transactions` table.
- `Amount` rejects zero and negative values, and `ConfirmationsAdded` rejects counts below 1.
- The domain does not compare the detected amount with the order amount, nor the detection time with
  `expiresAt`. In this feature the simulator always sends the exact amount (9.5), and both cases are
  out of scope. Feature 2 must add them before any other source of events exists: a different amount
  goes to `ON_HOLD`, not to `CONFIRMED` (`docs/diagramas.md`).

**Outcome:** Done on 2026-12-28. `PayinTest` failed against a stub `apply`, and its 41 cases pass
with the implementation, including the 28 invalid state and event pairs. `npm run typecheck` and
`npm test` pass.

### T5 — Asset catalog and creation validation

- **Status:** `[x]`
- **Traces to:** 2.1, 2.5, 3.2, 3.3, 4.1–4.8, 4.10, 4.11, 5.2, 5.3 (application half; 4.3 only for
  invalid formats); design "Application (use cases and ports)"
- **Depends on:** T3, T4

**Objective:** The application layer accepts only valid creation data and reports one stable code per
invalid field.

**TDD plan:**

1. **Test (red):**
   - `AssetCatalogTest` — `[2.1] offers USDC and USDT on ETHEREUM and POLYGON`, with 6 decimals each;
     `[2.5] requires 12 confirmations on ETHEREUM and 5 on POLYGON`.
   - `CreatePayinCommandTest`, parameterized by field: missing or blank required fields (4.1);
     omitted optional fields (4.2); malformed payer email (4.3); amounts `""`, `"0"`, `"-5"`, `"+5"`,
     `"1e6"`, `"1,5"`, `"1.10"` and one longer than the 78 digits of the column (3.2, 3.3);
     unsupported asset and network pair (2.1); unknown country (4.4); expiration 4, 5, 1440 and 1441
     (4.5); default of 30 (4.6); HTTP or malformed webhook (4.7); malformed wallet (4.8); document
     type (4.10); `client_order_id` of 0, 1, 64 and 65 characters or with forbidden ones (4.11).
   - Amount cases assert the codes of T3: `""` is `REQUIRED`; `"0"` and `"-5"` are `NOT_POSITIVE`;
     `"+5"`, `"1e6"`, `"1,5"` and `"1.10"` (a decimal point) are `INVALID_FORMAT`.
   - `[5.3] reports every invalid field at once with its code`.
2. **Implement (green):** the catalog as BFF configuration behind `ListAssets`, and
   `CreatePayinCommand` validation with the codes defined in T3. Check the amount against
   `^[1-9][0-9]*$` before creating the `BigInteger`, which would accept a leading `+`.
3. **Verify:** `npm run typecheck` && `npm test`.
4. **Close:** `feat(bff): add asset catalog and creation validation`

**Decision log:**

- The catalog content is in `AssetCatalogConfig` (infrastructure). `AssetCatalog` (application) only
  queries it, so validation tests use their own catalog.
- `CreatePayinCommand.validated` returns the command with blank optional fields as null and the default
  expiration. T6 hashes that result.
- A blank optional field counts as omitted.
- The email needs one `@`, no spaces and a dot in the domain. The spec fixes no format; T16 must not be
  looser without showing this error.
- A country code that is not two uppercase letters is `INVALID_FORMAT`; an unassigned one is
  `UNSUPPORTED_VALUE`. A `client_order_id` over 64 characters is `INVALID_FORMAT`.
- With a missing or unknown asset, the network is checked on its own.
- `expiration_minutes` arrives as an `Integer`, so T8 must also stop Jackson from truncating `5.5` or
  reading `"60"` as a number (4.5).

**Outcome:** Done on 2026-12-28. Against the stubs, 68 cases failed; all pass with the implementation
(77 of `CreatePayinCommandTest` and 2 of `AssetCatalogTest`). `npm run typecheck` and `npm test` pass.

### T6 — Create each order exactly once

- **Status:** `[x]`
- **Traces to:** 5.1, 5.5–5.8, 6.1, 9.11 (initial entry); design "Create an order", "Identifiers"
- **Depends on:** T4, T5

**Objective:** `CreatePayin` stores one order per `Idempotency-Key`, even under simultaneous requests.

**TDD plan:**

1. **Test (red):** `CreatePayinIT` (Testcontainers):
   - `[5.1] stores the order as CREATED with version 1 and its history entry`
   - `[5.5] same key and data returns the original order and token`
   - `[5.6] same key with different data is rejected`
   - `[5.7] simultaneous requests with one key create one order`: several threads released together,
     asserting one row and one shared `payin_id`
   - `[5.8] repeated client_order_id under another key is rejected and frees that key`
   - `[6.1] tokens have 32 random bytes and differ from every other identifier`
2. **Implement (green):** the `CreatePayin` use case in one transaction, and the `JdbcClient` adapters
   for `PayinRepository.insert`, `PayinRepository.findForUpdate` (loads the original order for a
   repeated request) and `IdempotencyStore` (`INSERT … ON CONFLICT DO NOTHING`). Hash the normalized
   command. Add `TokenGenerator` on `SecureRandom` and the `PAY-` reference generator.
3. **Verify:** `npm run typecheck` && `npm test`. Repeat the concurrency test 20 times without a
   failure.
4. **Close:** `feat(bff): create orders idempotently`

**Decision log:**

- New ports: `TransactionRunner`, so the application layer stays free of Spring, and
  `ReferenceGenerator`.
- `Payin` gains `reference`, `linkToken`, `asset` and `network`. `requiredConfirmations` comes from
  the catalog.
- The request hash is SHA-256 over the validated command, each value with its length. A new field of
  the command must be added to `RequestHash`.
- `ON CONFLICT (merchant_id, client_order_id) DO NOTHING` detects the duplicate of 5.8. Any other
  constraint still fails.
- `findForUpdate` already loads the transaction, which T10 needs. `findByToken` and `save` stay for
  T9 and T10.
- The first verification failed: no test checked the time of the history entry (9.11), and 5.6 only
  changed the amount. Both tests were completed; the production code did not change.

**Outcome:** Done on 2026-12-28, verified by `task-verifier` (PASS). `typecheck` and `npm test` pass (124
BFF unit tests and 39 integration tests, with the concurrency test run 20 times). 5.1, 5.5–5.8, 6.1
and the initial history entry of 9.11 are verified in the use case; their HTTP and UI halves stay
with T8 and T19.

### T7 — Merchant session, XSRF and error format

- **Status:** `[x]`
- **Traces to:** 1.1 (API half), 1.2, 1.4, 1.5, 1.6, 10.1; design "REST and security adapters"
- **Depends on:** T3

**Objective:** The BFF opens and closes the demo session, protects its routes, and returns every error
as `{ code, trace_id }`.

**TDD plan:**

1. **Test (red):** `SessionIT` on a real port, because the session cookie is written by Tomcat. The
   test copies cookies into requests by hand, because an HTTP client may not return `Secure` cookies
   over plain HTTP:
   - `[1.1] login starts a session, and GET /api/session then returns merchant_name`
   - `[1.1] a login that sends an existing session cookie gets a new session id`
   - `[1.2] the session cookie is HttpOnly, Secure and SameSite=Lax`
   - `[1.4] a request without a session gets 401 UNAUTHENTICATED`, for `GET /api/session` and for an
     `/api` route with no explicit rule; the 401 of `GET /api/session` still delivers the
     `XSRF-TOKEN` cookie that login needs, and creates no session
   - `[1.5] a POST without a valid XSRF token gets 403 CSRF_INVALID`, for a missing and a wrong token
   - `[1.5] after login and after logout, GET /api/session delivers a token that the next POST
     accepts`
   - `[1.6] the old cookie is rejected after logout`
   - `[10.1] 401, 403 and unexpected 500 responses carry code and trace_id`, with a `trace_id` of 32
     hexadecimal characters; the 500 comes from a test-only controller and its body has no exception
     text
2. **Implement (green):**
   - The Spring Security configuration: `csrf.spa()`, every route authenticated unless listed as
     public, and no request cache, which would otherwise create a session for anonymous requests.
   - The session controller. Spring Security does not do this for a custom controller, so login
     changes the session id and saves the security context explicitly; logout invalidates the session.
   - The cookie settings, the authentication entry point and the access-denied handler.
   - A `@RestControllerAdvice` that uses the same error format, with the trace id of the current span.
3. **Verify:** `npm run typecheck` && `npm test`.
4. **Close:** `feat(bff): add merchant session, xsrf and error format`

**Decision log:**

- `UserDetailsServiceAutoConfiguration` is excluded: it creates a default user and prints its password.
- `DemoMerchant` is the principal. Its name, `demo-merchant`, is the `merchantId` that use cases receive.
- Only `POST /api/session` is public. T9 adds `/api/pay/{token}` and T10 the simulator.
- `FallbackErrorController` replaces `/error`, so a failure in a filter also returns `code` and
  `trace_id`. The `ERROR` dispatch is permitted.
- Error responses fix `Content-Type` to JSON, so the `Accept` header cannot drop their body.
- 4xx errors that Spring detects by itself (unknown route, wrong method) keep their status with
  `VALIDATION_ERROR`; the contract has no other code for them.
- Login and logout do not rotate the XSRF token. No criterion asks for it; the session id does change.
- Error logs keep exception types and stack frames, never messages. Tomcat still logs the message of an
  exception thrown in a filter; left for T26.

**Outcome:** Done on 2026-12-28, verified by `task-verifier` (PASS). `typecheck` and `npm test` pass
(124 BFF unit tests and 51 integration tests). 1.1 (API half), 1.2, 1.4–1.6 and 10.1 are verified in
`SessionIT`. The first verification failed: with an `Accept` header that excluded JSON, errors returned
an empty 406 and the exception message reached the Tomcat log.

### T8 — Catalog and order creation endpoints

- **Status:** `[x]`
- **Traces to:** 2.2, 3.4, 5.1–5.6, 5.8, 5.13 (API half); design "API contract"
- **Depends on:** T6, T7

**Objective:** An authenticated merchant can read the catalog and create an order over HTTP.

**TDD plan:**

1. **Test (red):** `PayinApiIT`:
   - `[2.2] returns decimals and required confirmations per asset and network`
   - `[5.1] [5.13] returns 201 with payin_id, payment_url and status`
   - `[5.2] [5.3] returns 400 with one field_errors entry per invalid field`
   - `[3.4] rejects an amount sent as a JSON number with 400 VALIDATION_ERROR`
   - `[5.3] malformed JSON gets 400 VALIDATION_ERROR, not 500`
   - `[5.4] returns 400 VALIDATION_ERROR without an Idempotency-Key`
   - `[5.5] returns 200 with the same payin_id and payment_url`
   - `[5.6] returns 409 IDEMPOTENCY_KEY_REUSED`
   - `[5.8] returns 409 DUPLICATE_CLIENT_ORDER_ID`
   - response fields match `openapi.yaml`
2. **Implement (green):** the `GET /api/assets` and `POST /api/payins` controllers with `snake_case`
   mapping. Jackson must not coerce numbers to strings for `amount`. Extend the error advice of T7
   with the validation, unreadable body and conflict cases. Build `payment_url` from a configured
   public base URL whose default is `http://localhost:4200`.
3. **Verify:** `npm run typecheck` && `npm test`.
4. **Close:** `feat(bff): expose catalog and order creation`

**Decision log:**

- Wrong JSON types are rejected globally in `JsonConfig`, not only for `amount`: no number becomes a
  string, and no string, boolean or decimal becomes an integer (note from T5). T10 gets the same rule.
- A value of the wrong type also returns `field_errors` with `INVALID_FORMAT` for that field, so that 5.3
  holds. The planned tests did not cover it; one test was added. Jackson stops at the first such value,
  so only that field is reported.
- An empty or blank `Idempotency-Key` counts as missing (5.4).
- Spec change, approved by the user on 2026-12-28: 5.4 now also rejects a key longer than 255
  characters. Without the limit, a key of 6000 random characters got a 500, because it does not fit in
  the primary key index.
- The public base URL is the property `payin.public-base-url`, set in `application.yml`.
- `field_errors` is omitted from errors that have no invalid field.
- `PayinApiIT` uses MockMvc with the security filters; the real cookies are already covered by
  `SessionIT`.

**Outcome:** Done on 2026-12-28. The 20 planned cases of `PayinApiIT` failed before the controllers
existed, and the 3 added cases failed before their handler. The 3 cases of the key length were added after the
spec change; the 2 rejections failed first. `npm run typecheck` and `npm test` pass
(124 BFF unit tests and 77 integration tests). Without `JsonConfig`, 4 of the type cases fail. 2.2,
3.4, 5.1–5.6, 5.8 and 5.13 are verified over HTTP; their UI halves stay with T15, T16 and T19.

### T9 — Payment view endpoint

- **Status:** `[x]`
- **Traces to:** 3.4 (payment view), 6.2, 6.3, 6.4, 6.6 (API half), 7.9 (explorer URL); design
  "Payment view"
- **Depends on:** T6, T7

**Objective:** Anyone with a valid link token can read the order's public view, and nothing else.

**TDD plan:**

1. **Test (red):** `PaymentViewIT`:
   - `[6.2] returns the view without a session`
   - `[3.4] the amount is a JSON string of minor units`, with an amount larger than a `long`
   - `[6.3] an unknown token gets 404 PAYIN_NOT_FOUND`
   - `[6.4] the response has exactly the PaymentView fields of openapi.yaml`, for a new order and for
     one with a transaction inserted by SQL
   - `[6.4] payer data, payin_id and client_order_id values are absent from the body`
   - `[6.6] the 200 and 404 responses have Referrer-Policy: no-referrer`
   - `[7.9] explorer_url points to the explorer of the order's network`
2. **Implement (green):** `GetPaymentView`, `PayinRepository.findByToken` with its transaction,
   `PaymentView` built field by field, explorer base URLs in the network configuration, and the public
   route with its header. The not-found exception does not carry the token in its message.
3. **Verify:** `npm run typecheck` && `npm test`.
4. **Close:** `feat(bff): expose public payment view`

**Decision log:**

- `BlockExplorers` is apart from `AssetNetwork`, because the catalog endpoint returns that record and
  would have published a field that the contract does not have.
- `explorer_url` links to the transaction (`/tx/{hash}`) on etherscan.io or polygonscan.com. It is
  empty without a transaction.
- Every `PaymentView` field is always sent, with `null` when it has no value.
- `Referrer-Policy: no-referrer` is set on every response of the BFF, not only on the public route.
- Only `GET /api/pay/{token}` is public.
- `[6.4] … values are absent` also passed against the 401 of the missing endpoint, so it now asserts
  the 200 first.

**Outcome:** Done on 2026-12-28. The `PaymentViewIT` cases failed before the endpoint existed.
`npm run typecheck` and `npm test` pass (124 BFF unit tests and 85 integration tests). 3.4 (payment
view), 6.2–6.4, 6.6 (API half) and 7.9 (explorer URL) are verified over HTTP; their UI halves stay
with the payment page. Keeping the token out of logs and traces (6.5) stays with T26.

### T10 — Simulator endpoint and persisted transitions

- **Status:** `[x]`
- **Traces to:** 9.1–9.12; design "Simulator adapter", "Follow a payment"
- **Depends on:** T6, T7

**Objective:** In the `dev` profile, one request applies one event to an order and stores the result
atomically.

**TDD plan:**

1. **Test (red):**
   - `SimulatorIT` (`dev` profile): `[9.1] [9.12] applies one event without a session or XSRF token`,
     with response fields that match `openapi.yaml`; `[9.3]–[9.8] walks an order to SETTLED`, reading
     the stored address, `expires_at`, transaction (with the exact order amount) and confirmations
     after each step; `[9.10] [9.11] stores the version, and a history entry for each state change`;
     `[9.9] an invalid event gets 409 INVALID_TRANSITION and changes no row`; an unknown order gets
     404; an unknown `type`, or a missing or zero `count`, gets 400.
   - `SimulatorDisabledIT` (no `dev` profile): `[9.2] the simulator route does not exist`, asserting
     that no handler is registered and not only the response status.
2. **Implement (green):** `ApplyPayinEvent` with `findForUpdate` (T6) and `save` in one transaction,
   and the `@Profile("dev")` controller that generates addresses and hashes. The simulator adapter
   reads the order amount through `PayinRepository` to build `PaymentDetected`. The required
   confirmations come from the catalog (T5), because the `payins` table does not store them. The XSRF
   and session exemptions are also registered only in `dev`. A confirmation that does not change the
   state updates the version and adds no history entry.
3. **Verify:** `npm run typecheck` && `npm test`.
4. **Close:** `feat(bff): add step-by-step payment simulator`

**Decision log:**

- `findForUpdate` (T6) now locks the order row first and reads it in a second statement. In one
  statement, a request that waited for the lock saw the new order with the old transaction row: 12
  simultaneous confirmations all got 200 and only 1 was stored.
- `ApplyPayinEvent` and `PayinRepository.save` follow the design. `save` adds a history entry only when
  the status differs from the latest one, with the time of the BFF clock.
- The simulator has its own security chain in the `dev` profile, limited to its route, without XSRF or
  session. `SecurityConfig` did not change.
- To build `PaymentDetected`, the simulator reads the amount with `findForUpdate` outside a
  transaction. The amount never changes, so no lock is needed.
- `type` and `count` errors use `field_errors`: `REQUIRED`, `UNSUPPORTED_VALUE` or `OUT_OF_RANGE`.
  `count` is ignored for the other types.
- Nothing activates the `dev` profile yet; T11 or T29 must say how to start the BFF with it.

**Outcome:** Done on 2026-12-29. `npm run typecheck` and `npm test` pass (124 BFF unit tests and 98
integration tests). The `SimulatorIT` cases failed before the simulator existed. 9.1–9.12 are verified
against PostgreSQL; 9.13 stays with T11. `task-verifier` rejected the first version, because no test
proved the time of each history entry (9.11); after adding it, PASS.

### T11 — Simulator script

- **Status:** `[x]`
- **Traces to:** 9.13; design "Simulator script"
- **Depends on:** T8, T9 (both for Checkpoint A), T10

**Objective:** One command walks an existing order through every step up to `SETTLED`.

**TDD plan:**

1. **Test (red):** `scripts/simulate-payin.test.mjs` with `node --test` and a stub HTTP server:
   `[9.13] sends every event in order and adds confirmations one at a time until CONFIRMED`; `prints
   the error code and exits with a non-zero status`; `fails with usage help without a payin_id`.
2. **Implement (green):** `scripts/simulate-payin.mjs` without dependencies, with `--delay` (default
   4000) and a configurable base URL. Add the script tests to the root `npm test`.
3. **Verify:** `npm run typecheck` && `npm test`. **Checkpoint A**, manually: start PostgreSQL and the
   BFF in `dev`, create an order with an HTTP client, run the script and read `SETTLED` from the
   payment view. The e2e loop later runs the script against the full application.
4. **Close:** `feat: add script to simulate a full payment`

**Decision log:**

- The script adds confirmations while the status is `DETECTED`; the BFF decides when the order is
  `CONFIRMED`. The first version used a `CONFIRMING` status that does not exist; the manual run
  showed it.
- `--base-url` defaults to `http://localhost:8080`.
- The script needs the BFF in the `dev` profile:
  `npm run typecheck:bff` needs `JAVA_HOME`; start with
  `node scripts/mvnw.mjs spring-boot:run -Dspring-boot.run.profiles=dev`. T29 must write it in the run
  instructions.

**Outcome:** Done on 2026-12-29. `npm run typecheck` and `npm test` pass (3 script tests, 124 BFF unit
tests and 98 integration tests). Checkpoint A holds: against PostgreSQL and the BFF in `dev`, orders
created over HTTP reached `SETTLED` in the payment view through the script, on Polygon (5
confirmations) and Ethereum (12). Running it again gives `INVALID_TRANSITION` and exit code 1.
`task-verifier`: PASS. The e2e loop still runs the script against the full application (9.13).

### T12 — HTTP interceptors and error messages

- **Status:** `[x]`
- **Traces to:** 1.4 (browser half), 10.2, 10.4; design "HTTP interceptor and error handler"
- **Depends on:** T3

**Objective:** Every browser request carries a `traceparent`, and every failure becomes an `ApiError`
with a clear Spanish message.

**TDD plan:**

1. **Test (red):**
   - `trace.interceptor.spec.ts` — `[10.4] adds a valid traceparent, different for each request`.
   - `error.interceptor.spec.ts` — `maps the BFF error to ApiError`, with its code, trace id and field
     errors; `maps a network failure, and an error response without the BFF format, to a generic code
     with the trace id that was sent`; `[1.4] a 401 opens the login page`.
   - `error-messages.spec.ts` — `[10.2] every contract error code, field codes included, has a Spanish
     message`, iterating over the generated code arrays; `unknown codes use the generic message`.
2. **Implement (green):** the two functional interceptors, `ApiError` (extends `Error`, and its message
   never contains the URL), one map from codes to messages with the texts of the design, and
   `provideHttpClient`. The map is a `Record` over the generated code types, so a missing message
   fails `typecheck`, and it keeps the runtime fallback for unknown codes.
   `traceInterceptor` goes before `errorInterceptor`, so the second one can read the `traceparent`
   that was sent. The client uses relative URLs, so Angular's built-in XSRF support
   applies.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`.
4. **Close:** `feat(web): add tracing and error interceptors`

**Decision log:**

- A failure that the BFF does not describe gets the code `UNKNOWN_ERROR`, outside the contract.
- A 401 opens `/login` even when its body has another format. The route arrives in T14.
- `ApiError` has no HTTP status; callers decide by `code`.
- The design gives only some message texts. The others are new and the user reviews them.

**Outcome:** Done on 2026-12-29. `npm run typecheck`, `npm test` and `npm run lint` pass (8 frontend
tests, 3 script tests, 124 BFF unit tests and 98 integration tests). The new specs failed before the
code existed.

### T13 — `toMinorUnits`

- **Status:** `[x]`
- **Traces to:** 3.1, 3.2, 3.3; design "Money (`shared/money`)"
- **Depends on:** T2

**Objective:** The browser converts a typed amount to minor units exactly, or rejects it.

**TDD plan:**

1. **Test (red):** `to-minor-units.spec.ts`: `[3.1] converts exactly with 6, 7 and 18 decimals` and
   `[3.2] rejects more decimals than allowed`, using the table in `docs/CONTEXTO.md`, with
   `"1.1000000"` at 6 decimals rejected as 3.2 decides; `[3.3] rejects empty, zero, negative,
   exponential and comma amounts`, asserting the codes of T3: empty is `REQUIRED`; zero or negative
   is `NOT_POSITIVE`; exponent, comma or other text is `INVALID_FORMAT`; too many decimals is
   `TOO_MANY_DECIMALS`; an 18-decimal amount beyond
   `Number.MAX_SAFE_INTEGER`.
2. **Implement (green):** `AmountError` and `toMinorUnits` on strings and `bigint` only.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`. Confirm that `shared/money` has no
   `Number(`, `parseFloat` or `parseInt`.
4. **Close:** `feat(web): convert amounts to minor units exactly`

**Decision log:**

- `.5`, `5.`, `+5` and amounts with surrounding spaces are `INVALID_FORMAT`. T16 decides whether the
  form trims pasted amounts.
- Only spaces counts as empty (`REQUIRED`). Leading zeros are accepted: `007` is `7`.
- `AmountErrorCode` is extracted from the generated `FieldErrorCode`, with the four codes of the design.
- There is no length limit here. The BFF rejects more than 78 digits with `OUT_OF_RANGE`, and the form
  shows that error.

**Outcome:** Done on 2026-12-29. `npm run typecheck`, `npm test` and `npm run lint` pass (39 frontend
tests, 31 of them new, 3 script tests, 124 BFF unit tests and 98 integration tests). The new spec
failed before the code existed. `shared/money` has no `Number(`, `parseFloat` or `parseInt`.
`task-verifier`: PASS; the cases caught 13 deliberately wrong variants.

### T14 — Login page, session service and guard

- **Status:** `[x]`
- **Traces to:** 1.1, 1.3, 1.6 (browser half), 1.7, 11.1, 11.2; design "Frontend services", "Pages";
  `docs/design-system.md`
- **Depends on:** T7, T12

**Objective:** The merchant enters and leaves the console from the browser, and visitors without a
session land on the login page.

**TDD plan:**

1. **Test (red):**
   - `session.service.spec.ts` — `[1.1] login reads the session first to get the XSRF cookie, and
     continues when that read returns 401`; `[1.1] login reads the session again, which loads the
     merchant and guarantees a valid XSRF cookie`; `[1.6] logout calls the BFF and clears the merchant`;
     `[1.7] login and logout write nothing to localStorage`.
   - `session.guard.spec.ts` — `[1.3] redirects to /login without a session`; `after a reload, restores
     the merchant from the BFF and lets them in`.
   - `login.page.spec.ts` — `[1.1] "Entrar como comercio demo" opens /payins/new`; `a failed login shows
     its translated message and can be retried`; `[11.1] works with the keyboard`; `[11.2] has no axe
     violations`.
   - `create-payin.page.spec.ts` — `[1.6] the logout action returns to /login`.
2. **Implement (green):** `SessionService`, the guard, `LoginPage`, the lazy routes `/login` and
   `/payins/new` (a page with its heading and the logout action), and a redirect from `/` to
   `/payins/new`. Every login reads the session before and after its POST. Create the shared button
   style of `docs/design-system.md` (pill, solid `brand-900`, hover `brand-800`), which later pages
   reuse.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`. Manually, against the BFF, in
   Chrome: log in, reload, log out, and log in again without reloading.
4. **Close:** `feat(web): add demo login and session guard`

**Decision log:**

- `SessionService.restore()` is added to the design's interface: the guard and login read the session through it.
- The app's `SessionService` imports the generated one as `SessionApi`, since both have the same name.
- Logout with a 401 clears the merchant and counts as done: the session had already ended.
- The buttons use `aria-disabled` and `exhaustMap` instead of `disabled`, so they keep the focus.
- Fixed a T12 defect: the generated `login` and `logout` read text, so the BFF error arrived unparsed and
  became `UNKNOWN_ERROR`. `errorInterceptor` now parses it, with its own test.
- jsdom does not turn Enter into a click, so `[11.1]` checks a native, focusable button. The e2e loop
  checks the real keyboard.

**Outcome:** Done on 2026-12-29. `npm run typecheck`, `npm test` and `npm run lint` pass (56
frontend tests, 3 script tests, 124 BFF unit tests and 98 integration tests). The new specs failed
before the code existed. Manual check in Chrome, confirmed by the user: login, reload, logout, login
again without reloading, redirect without a session, and keyboard use.

### T15 — Asset and network selection

- **Status:** `[x]`
- **Traces to:** 2.2, 2.3, 2.4, 2.6; design "Frontend services", "Pages";
  `docs/design-system.md`
- **Depends on:** T14

**Objective:** The order form offers only the combinations that the BFF reports.

**TDD plan:**

1. **Test (red):** `create-payin-form.spec.ts` with a stubbed catalog that differs from the real one:
   `[2.2] options come from the BFF`; `[2.3] shows only the networks of the selected asset`; `[2.4]
   clears a network the new asset does not support`; `[2.4] keeps one it does support`; `[2.6] on
   failure shows an error with retry and disables submit`; `[2.6] a successful retry enables the
   form`.
2. **Implement (green):** a catalog service that exposes signals, and `CreatePayinForm`, a component
   rendered by `CreatePayinPage` that holds the reactive form with the asset and network controls. The
   page keeps the store and the result (T19). Create the shared field style of
   `docs/design-system.md`, which later forms reuse.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`.
4. **Close:** `feat(web): select asset and network from catalog`

**Decision log:**

- `CatalogService` is provided by `CreatePayinForm`, so every visit to the page reads the catalog again.
- `docs/design-system.md` does not define a field style. The new one uses existing tokens: `brand-600`
  border (3:1 or more on white) and `rounded-card`. No token changed.
- The submit button uses the native `disabled` while the catalog is not ready, so the form cannot be
  submitted (2.6). Login and logout keep `aria-disabled`.
- Added an axe test to the form, not listed in the plan.

**Outcome:** Done on 2026-12-29. `npm run typecheck`, `npm test` and `npm run lint` pass (63
frontend tests, 3 script tests and the BFF suite). The new spec failed before the code existed. No
manual check in the browser.

### T16 — Order form fields and validation

- **Status:** `[x]`
- **Traces to:** 3.2, 3.3, 3.4, 4.1–4.5, 4.7–4.11, 11.1, 11.2; design "Pages", "Creation request";
  `docs/design-system.md`
- **Depends on:** T13, T15

**Objective:** The form guides the merchant to a valid request and explains each error next to its
field.

**TDD plan:**

1. **Test (red):** extend `create-payin-form.spec.ts`:
   - `[3.4] a valid form emits one request, with the amount as a string of minor units`
   - `[4.1] [4.3] each required field shows its message and no request is emitted`
   - `[4.2] optional fields can be empty`, and are omitted from the emitted request
   - invalid values for 3.2, 3.3, 4.4, 4.5, 4.7, 4.8, 4.11 and the email format (4.3), parameterized,
     each showing its message and emitting nothing
   - `[4.10] offers the 4 document types`
   - `[3.2] the decimal limit follows the selected asset and network`, checking the amount again when
     the selection changes
   - `[4.3] messages are linked through aria-describedby`
   - `[4.9] focus moves to the first invalid field`
   - `[11.1] the form can be completed and submitted with the keyboard`
   - `[11.2] has no axe violations with and without errors`
2. **Implement (green):** the remaining controls, with the field style of T15, and their
   validators, and a `submitted` output that emits the `CreatePayinRequest`; T19
   connects it to the store. The amount validator calls
   `toMinorUnits` with the decimals of the selected pair; until a pair is selected, only the required
   asset and network errors block the form. Messages come from the map of T12. The country control uses
   a fixed ISO 3166-1 alpha-2 list. A hint says that an empty expiration means 30 minutes; the BFF
   applies that default (4.6, T5).
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`.
4. **Close:** `feat(web): validate order form accessibly`

**Decision log:**

- The fields are described in a list and rendered by one template loop, so label, hint, error and ARIA
  attributes are written once. Control names are those of the contract, ready for the BFF
  `field_errors` (T19).
- Errors appear after the first submission attempt and then follow each change. Showing them on blur
  would move the submit button while it is being clicked.
- An empty amount shows its required message even without a pair, because 4.1 asks for it. Its format
  and decimals are checked only when there is a pair.
- The country is a list, so an invalid code cannot be entered. The 249 codes come from the same Java 21
  function that the BFF uses; the names, from `Intl.DisplayNames`. After the user's review, the label is
  "Código de país" and each option shows the code first (`CO - Colombia`), as IT-TEST-005 names it.
- The expiration is a text input: a number input reports `abc` as empty, and it would be sent as
  omitted.
- Values made only of spaces count as empty, as in the BFF. Other values are sent as typed.
- The browser does not check the 78-digit limit of the amount. The BFF does (`OUT_OF_RANGE`).
- There is no error color token yet (T21), so errors use an icon, text, a thicker border and brand
  colors.
- jsdom does not turn Enter into a submission. The 11.1 test checks native controls, tab order and
  `requestSubmit`; the real keyboard check stays in "Open items".

**Outcome:** Done on 2026-12-29. `npm run typecheck`, `npm test` and `npm run lint` pass (105
frontend tests, 3 script tests and the BFF suite), and the production build works. The new tests
failed before the code existed. No manual check in the browser.

### T17 — `CreatePayinStore`

- **Status:** `[x]`
- **Traces to:** 5.9, 5.10, 5.11, 10.3; design "Frontend services"
- **Depends on:** T12

**Objective:** One creation intent sends one request at a time and reuses its key on retries.

**TDD plan:**

1. **Test (red):** `create-payin.store.spec.ts` with `HttpTestingController`:
   - `[5.9] ignores submissions while one is in progress`
   - `[5.10] a retry with the same data reuses the key`
   - `[5.11] changed data after a failure uses a new key`
   - `[10.3] a failed creation can be retried successfully`, which proves the stream survives errors
   - `starts a new intent after an order was created`
2. **Implement (green):** the store as in the design: `exhaustMap` with an inner `catchError`, the key
   kept with the serialized request, and `state` as a readonly signal.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`.
4. **Close:** `feat(web): add idempotent order creation store`

**Decision log:**

- The key is chosen inside `exhaustMap`, so an ignored submission cannot replace the key of the request
  in progress. An extra test covers it.
- The key is discarded only when an order is created. Every failure keeps it, because a lost response
  may hide an order that the BFF did create.
- Only the last attempt is remembered, as in the design. Changing the data and then restoring it uses a
  third key; if the first attempt had created the order, the BFF answers `DUPLICATE_CLIENT_ORDER_ID`.
- The comparison uses `JSON.stringify`, which depends on field order. The form always builds the
  request in the same order.

**Outcome:** Done on 2026-12-29. `npm run typecheck`, `npm test` and `npm run lint` pass (113
frontend tests, 3 script tests and the BFF suite). The new spec failed before the code existed, and
its tests detected 5 versions with deliberate errors. The page does not use the store until T19.

### T2b — Storybook setup

- **Status:** `[x]`
- **Traces to:** 12.2 (setup only; no criterion is proven here); design "Shared components
  (`shared/ui`)", "Testing strategy" (Storybook)
- **Depends on:** T2

**Objective:** Storybook builds with the application's tokens and Tailwind styles, so each shared
component can be documented in the task that creates it.

**TDD plan:**

1. **Test (red):** `npm run build-storybook` fails because the script does not exist.
2. **Implement (green):**
   - Storybook 11.1 for Angular with the packages it requires, including
     `@angular-devkit/build-angular` and `@angular/platform-browser-dynamic` in the Angular version of
     the workspace. No optional addons.
   - Builder options: load the global styles, set `experimentalZoneless: true`, and set
     `compodoc: false`, because it is on by default and needs another dependency.
   - One `Foundations/Tokens` story that shows the tokens of T2 using Tailwind classes.
   - Root scripts `storybook` and `build-storybook`. Include story files in `typecheck` and `lint`,
     and keep them out of the application build.
   - Convention for later tasks: stories live next to their component as `<name>.stories.ts`, and
     import only types from `@storybook/angular`, so Vitest can import them.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint` && `npm run build-storybook`. Open
   Storybook and confirm that the story shows the token colors, font and Tailwind spacing.
4. **Close:** `chore: set up storybook with design tokens`

**Decision log:**

- `browserTarget: frontend:build` is set in both targets. Without it `build-storybook` works, but
  `storybook` stops with `SB_FRAMEWORK_ANGULAR_0001`. Storybook also takes the global styles, fonts
  and assets from it, so they are not listed twice.
- `@angular-devkit/architect` and `@angular-devkit/core` were also installed: they are required peers.
  `zone.js` and `@angular/animations` are optional peers and were left out.
- `.storybook/tsconfig.json` type-checks the stories and the Storybook configuration. The build warns
  that `main.ts` is unused in that compilation; it stays, so that `typecheck` covers it.
- Storybook telemetry is disabled.
- `npm audit` reports 14 vulnerabilities in development tools and none in production dependencies.
- The story writes each Tailwind class in full, because Tailwind does not detect built names.
- A spacing section was added at the user's request: the test asks for spacing tokens too.

**Outcome:** Done on 2026-12-29. `build-storybook` failed because the script did not exist and
passes now; `storybook` serves the story. `typecheck`, `test` and `lint` pass (113 frontend, 3 script,
124 BFF unit and 98 integration tests), and the application build contains no story. A temporary broken story made
`typecheck` and `lint` fail. The user checked the story in the browser and confirmed the buttons,
spacing, colors and the three Poppins weights.

### T18 — `address-display` and copy action

- **Status:** `[x]`
- **Traces to:** 7.9 (component half), 11.5, 12.1, 12.2; design "Shared components (`shared/ui`)"
- **Depends on:** T2, T2b

**Objective:** A shared, documented component shows an address, hash or link, copies its full value
and confirms the copy.

**TDD plan:**

1. **Test (red):** `address-display.spec.ts`:
   - `shows the full value by default`
   - `a truncated value still copies in full and keeps its full accessible text`
   - `[7.9] links to the explorer when explorerUrl exists`, with `rel="noopener noreferrer"`, and
     shows no link without it
   - `[11.5] confirms the copy visibly and through a live region`
   - `reports a failed copy instead of confirming it`
   - `[12.2] has stories for full, truncated and with explorer link`, importing the story file
   - no axe violations
2. **Implement (green):** `address-display`, its story file, and an internal copy button on the Angular
   CDK clipboard and `LiveAnnouncer`, which T20 reuses. Add `@angular/cdk` if it is not installed yet.
   Full values wrap instead of overflowing.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint` && `npm run build-storybook`.
4. **Close:** `feat(web): add address display with accessible copy`

**Decision log:**

- `@angular/cdk` 22.3.5 was installed; the stack already approves it.
- A truncated value shows its first 6 and last 4 characters, hidden from screen readers, which get the
  full value from an `sr-only` text. A value that is already short stays whole.
- The confirmation reads "Copiado: <label>" to screen readers, so it says which value was copied. The
  visible one disappears after 3 seconds, or at once if the value changes. A failure message stays,
  because it asks the person to act.
- `explorerUrl` accepts `null`, as `explorer_url` does in the contract. The link opens another tab and
  its text says so.
- The tests replace the CDK clipboard, because jsdom cannot copy. The real copy needs a browser.

**Outcome:** Done on 2026-12-29. The new spec failed before the code existed. `typecheck`, `test`,
`lint` and `build-storybook` pass (124 frontend, 3 script, 124 BFF unit and 98 integration tests). The user checked the
copy action of the 3 stories in the browser. No page uses the component until T19.

### T19 — Order submission, result and BFF errors

- **Status:** `[x]`
- **Traces to:** 5.3 (browser half), 5.8 (message), 5.9, 5.12–5.14, 10.2 (shown on the form), 10.3,
  11.1, 11.2; design "Pages", "Error handling";
  `docs/design-system.md`
- **Depends on:** T8, T16, T17, T18

**Objective:** The merchant submits the form and gets either the payment link or a clear way to
recover.

**TDD plan:**

1. **Test (red):** extend `create-payin.page.spec.ts`:
   - `[5.9] submit is disabled while the request is in progress`
   - `[5.12] shows the payment link with a copy action`
   - `[5.12] only the payment link opens in another tab` (added on 2026-12-29)
   - `[5.13] shows the payin_id with a copy action`
   - `[5.14] "Crear otra orden" opens an empty form ready to use` (added on 2026-12-29)
   - `[5.3] BFF field errors appear on their controls and the first one gets focus`, including a
     nested `payer` field
   - `[5.8] shows "Ya existe una orden con ese identificador" on that field`
   - `[10.2] errors without a field show their translated message on the form`, parameterized with
     `CSRF_INVALID` and `IDEMPOTENCY_KEY_REUSED`
   - `[10.3] a network failure and a 500 keep the data and offer a retry`
   - `[11.1] focus moves to the result heading, and both copy actions work with the keyboard`
   - `[11.2] the result has no axe violations`
2. **Implement (green):** connect the `submitted` output of `CreatePayinForm` to `CreatePayinStore`,
   and pass the submitting state and the BFF `field_errors` back to the form. Reuse the button style
   of T14. Map `field_errors` to controls, show
   other errors in one form-level message, and show the result with `address-display`. Move focus to
   the result heading.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`. **Checkpoint B**, manually, against
   the BFF: create an order, repeat its identifier, and stop the BFF to see the retry.
4. **Close:** `feat(web): submit orders and show payment link`

**Decision log:**

- The form receives `submitting` and the `ApiError`, and decides what each field shows. An error of a
  field that the form does not have, such as `Idempotency-Key`, appears as the form-level message.
- A BFF error is set on its control and leaves when that field changes. Until then the form does not
  send the same data again, because the BFF would reject it again.
- While submitting, the button uses `aria-disabled`, as in T14: the native attribute would take the
  focus away from a keyboard user. The form and the store both ignore further submissions.
- After a network failure or a 500, the submit button reads "Reintentar". The store reuses the key.
- The message of 5.8 said "este identificador" since T12. It now says "ese", as in the spec.
- The result replaces the form, so the same order cannot be sent again by mistake. The spec defined no
  action to create another order, so the user approved criterion 5.14 on 2026-12-29. The focus goes to
  the page title, because the button that had it disappears.
- At the user's request on 2026-12-29, after T23, 5.12 also asks for a link that opens the payment page.
  `address-display` has a new `navigable` input, with its story, and Angular sanitizes the URL. It opens
  another tab, so the merchant does not lose the `payin_id`, and sends no referrer.

**Outcome:** Done on 2026-12-29. The 14 new tests failed before the code existed. `typecheck`, `test`
and `lint` pass (138 frontend, 3 script, 124 BFF unit and 98 integration tests), and the production build works. The
independent verification of Checkpoint B passed. It found that the 5.9 test did not notice the native
`disabled`, because jsdom keeps the focus; an assertion was added. The user did the manual check and
confirmed the message on the field. The 5.14 button came after both checks; the user then
tried it in the browser and it works.

### T20 — Amount formatting and `amount-display`

- **Status:** `[x]`
- **Traces to:** 3.5, 3.6, 3.7, 11.5, 12.1, 12.2; design "Money (`shared/money`)", "Shared components"
- **Depends on:** T2b, T18

**Objective:** Any amount is displayed with every significant digit and copied in plain form, by one
documented component.

**TDD plan:**

1. **Test (red):**
   - `format-minor-units.spec.ts`: `[3.5] formats 1250500000 with 6 decimals as 1,250.50 by default
     and 1.250,50 in es-CO`; `[3.6] keeps every significant decimal and at least two`, with 6, 7 and
     18 decimals; an 18-decimal amount beyond the safe range of `number`, digit by digit, in both
     locales; `[3.7] toPlainAmount returns 1250.50 in any locale`.
   - `amount-display.spec.ts`: `[3.5] shows the amount followed by the asset`; `[3.7] [11.5] copies the
     plain amount and confirms it`; `shows no copy action unless copyable`; `[12.2] has stories for
     es-419, es-CO, 18 decimals and copyable`; no axe violations.
2. **Implement (green):** `formatMinorUnits`, `toPlainAmount`, the component with the copy button of
   T18, and its story file.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint` && `npm run build-storybook`.
   Confirm that `shared/money` never converts an amount to `number`. Open the 4 stories in Storybook:
   `amount` is a `bigint`, which JSON cannot serialize, and the build does not render stories.
4. **Close:** `feat(web): display and copy exact amounts`

**Decision log:**

- Both functions share one split into integer and decimals, so the shown and the copied amount cannot
  differ in their digits.
- The decimal separator comes from formatting a constant zero with `Intl`, never from the amount.
- The copied amount keeps at least two decimals, as in the example of 3.7 (`1250.50`).
- The copy action is named "Copiar: Monto". The component has no `label` input, as in the design.
- A very long amount wraps instead of overflowing, for the 320 px width of 11.6.
- Storybook 11.1 serializes `bigint` args by itself, according to its code, so the stories pass them
  directly.

**Outcome:** Done on 2026-12-29. The new specs failed before the code existed. `typecheck`, `test`, `lint` and
`build-storybook` pass (160 frontend and 3 script tests, 124 BFF unit tests and 98 integration tests),
and `shared/money` never converts an amount to `number`. The user checked the 4 stories in the browser.

### T21 — State tokens and `status-badge`

- **Status:** `[x]`
- **Traces to:** 7.8, 7.11, 11.2 (contrast of state colors), 12.1, 12.2, 12.3; design "Shared
  components"; `docs/design-system.md`, `docs/diagramas.md`
- **Depends on:** T2b, T3

**Objective:** Each of the 8 states has one protected, documented representation with text, icon and
color.

**TDD plan:**

1. **Test (red):** `status-badge.spec.ts`, parameterized over the 8 states:
   - `[7.11] shows the label, icon and color token defined in docs/diagramas.md`, with the expected
     values written literally in the test so a change to the map fails
   - `[7.8] only SETTLED uses the success color and the completed label`
   - `[11.2] each text and background pair in tokens.css reaches a 4.5:1 contrast`
   - `[12.3] has one story per PayinStatus`, importing the story file
   - `field errors use the status-error color and keep their icon and text` (added on 2026-12-29)
   - no axe violations; icons are hidden from assistive technology
2. **Implement (green):** the state colors of `docs/design-system.md` in `tokens.css`, the labels,
   icons and messages of `docs/diagramas.md`, the `Record<PayinStatus,
   StatusPresentation>`, the component and its story file. Icons are inline SVG, without a new
   dependency. The `CREATED` spinner stops under `prefers-reduced-motion`.
   The field errors of the forms (`.field-error` and the invalid `.field` border) use `status-error`.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint` && `npm run build-storybook`.
4. **Close:** `feat(web): add order status badge`

**Decision log:**

- Approved by the user on 2026-12-29, before starting: field errors also use `status-error`, which was
  defined only for `FAILED`. Record this use in `docs/design-system.md`.
- Each state color has two tokens: `status-<name>` for the text and `status-<name>-soft` for the
  background. The values are those of `docs/design-system.md`.
- The map also holds the message for the payer, which T24b shows. The badge shows only the label.
- The `ON_HOLD` message has no reason, because the contract has no field for it (see "Open items").
- The class names are written in full in the map, because Tailwind does not find built names.
- The tests read the CSS files as text, with the `loader` import attribute of Angular. jsdom does not
  apply Tailwind, so the contrast is calculated from the tokens.
- The `Foundations/Tokens` story also shows the state colors.

**Outcome:** Done on 2026-12-29. The new spec failed before the code existed. `typecheck`, `test`, `lint` and
`build-storybook` pass (195 frontend and 3 script tests, 124 BFF unit tests and 98 integration tests).
The user checked the 8 stories and the field errors in the browser.

### T22 — `PaymentStore` polling

- **Status:** `[x]`
- **Traces to:** 6.3 (polling stops), 8.1–8.6 (state half); design "Frontend services"
- **Depends on:** T12

**Objective:** The browser holds the latest authorized view of an order and knows when it may be
outdated.

**TDD plan:**

1. **Test (red):** `payment.store.spec.ts` with fake timers:
   - `[8.1] requests immediately and then every 3 seconds`; `slow responses never overlap`
   - `[8.1] keeps polling while EXPIRED and ON_HOLD`
   - `[8.2] stops at SETTLED and at FAILED`
   - `[8.3] stops when the store is destroyed`
   - `[8.4] ignores an equal or lower version`
   - `[8.5] a failure keeps the view, sets stale and keeps polling`
   - `[8.5] a failed first request sets stale and keeps polling`
   - `[8.6] the next success clears stale`, including when its version is unchanged
   - `[6.3] a 404 sets notFound and stops`
2. **Implement (green):** the store as in the design, with `timer(0, 3000)`, `exhaustMap` and an inner
   `catchError`.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`.
4. **Close:** `feat(web): poll payment state by version`

**Decision log:**

- `watch(token)` clears the previous order and cancels its polling with `switchMap`. Versions of two
  orders cannot be compared, so a lower version of the new one would be ignored.
- Only the code `PAYIN_NOT_FOUND` means an unknown link. Any other error is a failure: the view is
  marked as stale and polling goes on.
- A success clears `stale` even when its version is ignored: the BFF answered, so the view is current.
- A request that never ends blocks the next polls without a warning. The timeout is left to feature 2
  (see "Open items").

**Outcome:** Done on 2026-12-29. The new spec failed before the code existed. `typecheck`, `test` and
`lint` pass (211 frontend and 3 script tests, 124 BFF unit tests and 98 integration tests). The
independent verification passed. It found that no test covered an error with a BFF code, such as a 500;
the test was added afterwards and detects that fault. The visible warning of 8.5 and 8.6 is T25, and
T23 provides the store in the page.

### T23 — Payment page: link and payment instructions

- **Status:** `[x]`
- **Traces to:** 6.2, 6.3, 6.4, 6.6 (browser half), 7.1–7.4, 7.12, 11.1, 11.2, 11.6; design "Pages";
  `docs/design-system.md`
- **Depends on:** T18, T20, T21, T22

**Objective:** The payer opens a link and sees exactly what to send, where and on which network.

**TDD plan:**

1. **Test (red):** `payment.page.spec.ts`:
   - `[6.2] /pay/:token opens without a session`
   - `[6.3] an unknown token shows "Este enlace no es válido"`
   - `[6.4] extra private fields in a stubbed response never reach the page`
   - `[6.6] adds the no-referrer meta tag and removes it on leaving`
   - `[7.1] CREATED says the address is being prepared and shows none`
   - `[7.2] AWAITING_PAYMENT shows the exact amount, asset, network and full address`
   - `[7.3] [11.1] the amount and the address can be copied with the keyboard`
   - `[7.4] warns about another network or asset`
   - `[7.12] the test environment notice is visible while loading, in CREATED and in
     AWAITING_PAYMENT, without a dismiss action`
   - `[11.2] no axe violations` in each case
2. **Implement (green):** the lazy route `/pay/:token` and `PaymentPage` with its store, a loading
   state, the two states and the notice text of the design, placed next to the address while one is
   shown. Single-column layout that wraps long values, with no fixed widths. Buttons reuse the
   style of T14.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`. Manually: check the
   `Referrer-Policy` header of the served page, and the layout at 320 px. The e2e loop confirms 11.6.
4. **Close:** `feat(web): show payment instructions`

**Decision log:**

- The badge, its message and the reference are shown for every state, because they come from the
  protected map. T24b adds the content that belongs to each of the other 6 states.
- The address is shown only in `AWAITING_PAYMENT`, even if a response carries one in another state.
- The spec does not fix the wording of the 7.4 warning: "Envía solo USDC por la red ETHEREUM. Si usas
  otra red u otro activo, puedes perder los fondos." Approved by the user on 2026-12-29.
- The page watches the token of the route, because the router reuses the page when only the token
  changes.
- The tests open the link through the real routes, so a guard on `/pay/:token` would make them fail.
- If the first request fails, the page keeps the loading text and polling goes on. Its warning is T25.
- The manual check found a defect of T18: the text of `LiveAnnouncer` was visible, because the service
  does not load the CSS of its class. `styles.css` now imports `a11y-prebuilt.css` of the CDK. It has
  its own test and commit (`1580cbe`).

**Outcome:** Done on 2026-12-29. The new spec failed before the code existed. `typecheck`, `test` and
`lint` pass (230 frontend and 3 script tests, 124 BFF unit tests and 98 integration tests). The served
page has `Referrer-Policy: no-referrer`. The user checked the page at 320 px and the 7.4 warning in the
browser. The e2e loop still has to confirm 11.6.

### T24a — `confirmation-progress`

- **Status:** `[x]`
- **Traces to:** 7.5 (component half), 12.1, 12.2, 12.4; design "Shared components (`shared/ui`)"
- **Depends on:** T2b

**Objective:** A shared, documented component shows the confirmations reported by the BFF, with an
adapted message when only one is required.

**TDD plan:**

1. **Test (red):** `confirmation-progress.spec.ts`:
   - `[7.5] shows "5 de 12" with an accessible name`
   - `[12.4] shows an adapted message, without a count, when one confirmation is required`, both before
     and after it arrives
   - `[12.2] has stories for none, partial, complete and single confirmation`, importing the story file
   - no axe violations
2. **Implement (green):** the component with `current` and `required` inputs, and its story file. It is
   not a live region, so a new confirmation is not announced (11.4). Record the wording of the adapted
   message in the Decision log, because the spec does not fix it.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint` && `npm run build-storybook`.
4. **Close:** `feat(web): add confirmation progress`

**Decision log:**

- Wording for a single confirmation. Before it arrives: "Esta red solo necesita una confirmación. La
  estamos esperando.", chosen by the user on 2026-12-29. After: "La red ya confirmó la transferencia."
  Neither says that the payment is complete, because only `SETTLED` does.
- The bar is a native `<progress>` inside a `<label>`, so its accessible name is the visible text:
  "Confirmaciones de la red 5 de 12". A single confirmation shows no bar.
- The bar uses `status-progress`, the color of `DETECTED` and `CONFIRMED`, also when it is full. Green
  stays only for `SETTLED`.

**Outcome:** Done on 2026-12-29. The new spec failed before the code existed. `typecheck`, `test`, `lint` and
`build-storybook` pass (244 frontend and 3 script tests, 124 BFF unit tests and 98 integration tests).
The user checked the 5 stories in the browser. T24b uses the component in the page.

### T24b — Payment page: confirmations and outcome states

- **Status:** `[x]`
- **Traces to:** 7.5–7.10, 7.12, 11.2, 11.6; design "Pages";
  `docs/design-system.md`
- **Depends on:** T9, T11, T19, T23, T24a

**Objective:** The payer sees the real progress after paying, and only `SETTLED` reads as complete.

**TDD plan:**

1. **Test (red):** extend `payment.page.spec.ts`:
   - `[7.5] DETECTED says the transfer is not confirmed and shows progress`
   - `[7.6] CONFIRMED says crediting is pending`
   - `[7.7] SETTLED says the payment is complete and shows its summary`: amount, asset, network,
     reference and transaction
   - `[7.8] no other state contains the completed message`
   - `[7.9] shows the hash with its explorer link whenever a transaction exists`, including `ON_HOLD`,
     and nothing when there is none
   - `[7.10] EXPIRED, ON_HOLD and FAILED show the badge, a message and the reference`, without the
     deposit address
   - `[7.12] the test environment notice stays visible in these 6 states`
   - `[11.2] no axe violations` in each state
2. **Implement (green):** the 6 remaining states, with the messages of `docs/diagramas.md`. `ON_HOLD`
   omits the reason, because the contract does not include it yet. Reuse the shared styles of T14 and
   the payment page layout of T23.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`. **Checkpoint C**, manually: create
   an order in the browser, open its link and run the script to `SETTLED`.
4. **Close:** `feat(web): show payment progress and outcome`

**Decision log:**

- The reference can be copied in `EXPIRED`, `ON_HOLD` and `FAILED`, because `docs/diagramas.md` lists
  that action. It uses `address-display`, as the `payin_id` does after creating an order.
- The progress is shown only in `DETECTED`. In `CONFIRMED` the message already says that the network
  confirmed the payment, so the received single-confirmation message is seen only in Storybook.
- The transaction is shown in any state that has one, with the full hash. In `SETTLED` it is part of the
  summary, together with the reference.
- The verification found two test gaps, closed before the commit: the page follows the token when only
  the token changes (T23), and the progress is absent outside `DETECTED`. Both tests were seen failing
  against a copy with those faults.

**Outcome:** Done on 2026-12-29. The tests of the new content failed before the code existed. `typecheck`,
`test` and `lint` pass (286 frontend and 3 script tests, 124 BFF unit tests and 98 integration tests).
Checkpoint C holds: the user created an order in the browser and followed it to `SETTLED` with the
script, and checked the page at 320 px. The independent verification passed for T20, T21, T23, T24a and
T24b. The e2e loop still has to confirm 11.6.

### T25 — State announcements and outdated-data warning

- **Status:** `[x]`
- **Traces to:** 8.5, 8.6 (browser half), 11.3, 11.4; design "Pages"
- **Depends on:** T24b

**Objective:** The payer notices each state change and any loss of connection, without repeated
announcements.

**TDD plan:**

1. **Test (red):** `payment.page.spec.ts` with fake timers:
   - `[11.3] a new state changes the text of the aria-live="polite" region`
   - `[11.4] polls and new confirmations in the same state do not touch the region`, checked with a
     `MutationObserver`
   - `[8.5] a failed poll keeps the state and shows the outdated-data warning`
   - `[8.5] a failed first request shows a connection warning instead of only the loading state`
   - `[8.6] the next successful poll removes the warning`
2. **Implement (green):** one live region for the state that exists from the first render and depends
   only on `status`. A separate `role="status"` container holds the visible warning bound to `stale`,
   so repeated failures do not announce it again.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`. Manually: stop and restart the BFF
   with the page open.
4. **Close:** `feat(web): announce state changes and stale data`

**Decision log:**

**Outcome:** Done on 2026-12-29 by T7 of `docs/specs/2026-12-29-tiempo-real/tasks.md`, whose criteria 6.7–6.9,
6.13 and 6.14 replace 8.5, 8.6, 11.3 and 11.4. The tests carry those numbers.

### T26 — Token privacy and trace id in BFF logs

- **Status:** `[x]`
- **Traces to:** 6.5, 10.5, 10.7 (BFF half); design "REST and security adapters", "Token privacy"
- **Depends on:** T8, T9

**Objective:** Every request can be followed by its trace id without exposing the link token or
personal data.

**TDD plan:**

1. **Test (red):** `LogPrivacyIT`, capturing log output and exported spans with a test span exporter.
   `@SpringBootTest` turns off trace reporting, so the test enables it with `@AutoConfigureTracing`,
   samples every request, and first asserts that spans were captured, so it cannot pass on an empty
   list:
   - `[6.5] a valid and an unknown token are absent, and /api/pay/{token} is present`
   - `[6.5] a token in a path that matches no route, /api/pay/<token>/extra, is absent`
   - `[10.5] the trace id sent in traceparent appears in the request log and in the error trace_id`
   - `[10.7] creating an order, valid or rejected, logs no payer name, document or email`
   - `[6.5] [10.7] a database failure during creation gets a 500 whose log and spans contain no payer
     data or token`, forced with a temporary `CHECK` constraint that the test removes
2. **Implement (green):**
   - One structured log line per request with method, route template, status and trace id. It also
     covers requests rejected by Spring Security. Without a matching route it writes a fixed value,
     never the real path.
   - The custom `ServerRequestObservationConvention`, and Tomcat access logs disabled.
   - `logServerErrorDetail=false` on the PostgreSQL connection, so its exceptions omit row values.
   - No trace export by default, because this feature has no collector: no OTLP trace endpoint.
     Metrics export is already disabled in T1.
3. **Verify:** `npm run typecheck` && `npm test`. Remove the custom convention temporarily, confirm
   that the test fails, and restore it.
4. **Close:** `feat(bff): trace requests without exposing tokens`

**Decision log:**

- From T7: Tomcat logs the message of an exception thrown in a servlet filter. A 5xx that Spring
  handles by itself is not logged by `ApiExceptionHandler`. Cover both here.
- It runs on the branch `feat/cierre-flujo-minimo`, created from `feat/tiempo-real`, so it also covers the
  real-time channel, which is logged when it opens.
- The test found two leaks that the plan did not mention. Tomcat writes at INFO the path that it cannot parse,
  so that logger starts at WARN. The spans of Spring Security, one per filter, record the message of any
  exception, so they are off.
- `RequestLogFilter` also answers for an exception of a filter: it logs it without its message, and Tomcat
  and the span never see it.
- `http.url` holds the route template in each span, or `UNKNOWN` if no route matched.

**Outcome:** Done on 2026-12-29. 13 of the first 14 tests failed before the change. `typecheck:web`, `lint` and
all the tests pass (183 unit and 144 integration tests of the BFF, 370 of the frontend, 15 of the scripts).
Five faults introduced in copies, one of them removing the custom convention, were detected. The user checked
in the terminal of the BFF that the lines have the route and the trace id, without the token or the payer.

**Change after closing (2026-12-29, approved by the user):** the logs are now JSON, one object per line, with
`method`, `route`, `status` and `trace_id` as fields. Only the `dev` profile keeps the text format. It uses the
`logstash` format that Spring Boot includes, without new dependencies. The tests failed first; the BFF passes
184 unit and 144 integration tests.

### T27 — Global error handler

- **Status:** `[x]`
- **Traces to:** 6.5, 10.6, 10.7 (browser half); design "HTTP interceptor and error handler"
- **Depends on:** T12

**Objective:** Unhandled browser errors are recorded with enough context to trace them and nothing
private.

**TDD plan:**

1. **Test (red):** `app-error-handler.spec.ts`, capturing every console method:
   - `[10.6] records name, code, trace id and route pattern as JSON`, for an `ApiError` and for a plain
     `Error` without code or trace id
   - `[10.6] receives errors thrown outside Angular and rejected promises`
   - `[6.5] on /pay/:token, an error whose message contains the payment URL is recorded without the
     token`
   - `[10.7] an error whose message and cause contain a payer name, document and email is recorded
     without them`
2. **Implement (green):** `AppErrorHandler` in place of Angular's `ErrorHandler`, and
   `provideBrowserGlobalErrorListeners()`. It records only the four fields above, with the route
   pattern (`/pay/:token`) and never the current URL. It does not print the error, its message, its
   stack or its cause.
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`.
4. **Close:** `feat(web): record unhandled errors safely`

**Decision log:**

- `code` also accepts the number of an Angular error: without its message, it is what identifies it.
- `name` is read only from an `Error`. Anything can be thrown, and the `name` of another object could be the
  one of a person.
- The route is `UNKNOWN` before any route is open, as in the BFF logs. `main.ts` uses the same function if the
  application cannot start.
- The listeners are tested in an application created with the real configuration, because `TestBed` throws each
  error again after the handler.

**Outcome:** Done on 2026-12-29. The 12 tests failed before the change. The frontend `typecheck`, `lint`, build
and 382 tests pass; the BFF and script tests were not repeated, because their code did not change. Five faults
introduced in a copy were detected. The user threw an error and rejected a promise on the payment page, and
the console showed only the four fields.

### T29 — Playwright setup and run instructions

- **Status:** `[x]`
- **Traces to:** no criterion directly; enables the e2e part of 9.13, 11.1, 11.2 and 11.6; design "End
  to end (Playwright)", and the README notes in "Design decisions and trade-offs"
- **Depends on:** T11, T24b

**Objective:** One command starts the full application for e2e tests, and a newcomer can run the flow
from the README.

**TDD plan:**

1. **Test (red):** `npm run test:e2e -- --pass-with-no-tests` fails because the script does not exist.
2. **Implement (green):**
   - Root script `dev`, a small Node launcher without dependencies: it runs `docker compose up -d
     --wait`, then the BFF in the `dev` profile and the frontend, and stops both on exit.
   - `@playwright/test` and axe support, and the root script `test:e2e`.
   - `playwright.config.ts`: `e2e/` as its test folder, `baseURL` `http://localhost:4200`, one worker,
     a desktop project and a 320 px project, traces and screenshots kept on failure, and a JSON report
     in `test-results/e2e-results.json`, which `healer` reads.
   - Its `webServer` runs `npm run dev` with `reuseExistingServer` and waits for
     `http://localhost:4200/api/session`. The 401 of that route proves that the proxy and the BFF are
     both ready. Set a timeout that allows a first Maven build.
   - README: requirements, browser installation (`npx playwright install chromium`), how to run, the
     simulator script, Storybook, recommended browsers, `docker compose down -v` after a schema
     change, and `schema.sql` instead of Flyway.
   - **Do not create specs in `e2e/`.**
3. **Verify:** `npm run typecheck` && `npm test` && `npm run lint`. The command in step 1 now starts
   the 3 services, exits with 0 and leaves no BFF or frontend process running. The flag is only for
   this check and is not part of the script. Follow the README from a clean copy of the project.
4. **Close:** `chore: set up playwright and run instructions`

**Decision log:**

- The launcher ends with an error if the BFF or the frontend stops, so a failure does not leave the other one
  running. On Windows it uses `taskkill` on the whole tree, because Maven runs the BFF in another process.
- The README covers how to run, the scenarios, the assumptions and the scope. The architecture summary, the
  risks and the rest that the test asks for are added at the end of the project.
- Known limit: while the BFF is down, the Angular development server writes the path of each failed request,
  token included, in the local terminal. It is not part of the BFF nor of a production build.

**Outcome:** Done on 2026-12-29. `npm run test:e2e` failed first, because it did not exist; now it starts the 3
services, exits with 0 and leaves no process running. Every suite passes (382 frontend, 15 script, 184 unit and
144 integration tests), with `typecheck:web` and `lint`. In a clean copy, the README steps started the application, and a
temporary test passed on the login and creation pages at both sizes, with axe (contrast included) and without
horizontal scrolling. Stopping the BFF also stopped the frontend. The user checked Ctrl+C on Windows. It was
not tried on macOS or Linux.

---

## Open items

- **Feature 1 is not finished** until `/verify-implementation` passes. It runs after T29, because it
  requires every task to be `Done`.
- **Deferred tasks:** none; T25, T26, T27 and T29 are done.
- **Criteria still open because of that order:**

  | Criterion | Pending part | Closed by |
  |---|---|---|
  | 9.13 | The script against the full application, in a browser | T29, then `/verify-implementation` |
  | 11.1 | Keyboard use and visible focus in a real browser | T29, then `/verify-implementation` |
  | 11.2 | axe on real pages, contrast included | T29, then `/verify-implementation` |
  | 11.6 | The layout at 320 px in a real browser | T29, then `/verify-implementation` |

- **`ON_HOLD` reason:** `docs/diagramas.md` shows a reason, but `PaymentView` has no field for it.
  Feature 2 adds it to the contract.
- **For feature 4, telemetry (requested by the user on 2026-12-29):** an endpoint in the BFF that receives the
  browser errors and the Web Vitals, with fixed, validated fields of limited size, and logs them with the
  trace id. `AppErrorHandler` will use it in addition to the console. Its spec must decide:
  - how to limit its use, because the payment page has no session and the endpoint would be public;
  - that the route is one of the known patterns, never free text;
  - that a failure to send is not reported again, to avoid a loop.
- **Wallet checksum:** 4.8 is implemented as `0x` followed by 40 hexadecimal characters. The EIP-55
  checksum is not verified.
- **Text limits:** the spec sets no maximum length for the name, description, email or document number.
- **ADRs:** required by the test but not part of this spec. The frontend component diagram, also
  outside this spec, was drawn in `docs/diagramas.md` when Checkpoint C closed (2026-12-29).
- **Before `/verify-implementation`:** the agent files that expect port 3000 and `app/**/page.tsx`
  (`.claude/agents/generate-tests.md`, `.claude/skills/plan-test-cases`,
  `.claude/skills/verify-implementation`) must be adapted to Angular on port 4200, and `.mcp.json`
  and `.claude/settings.json` created.
- **Polling request timeout:** left to feature 2.
- **Wording to review:** the user reviews the connection warnings (T25) when that task closes.
