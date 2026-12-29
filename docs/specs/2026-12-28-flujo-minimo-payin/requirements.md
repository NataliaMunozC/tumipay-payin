# Requirements — Minimal Pay-in Flow (`flujo-minimo-payin`)

**Status:** Approved (2026-12-28; 5.14 added, and 5.12 extended with the link, on
2026-12-29)
**Date:** 2026-12-28
**Author:** NataliaMunozC

## Introduction

A merchant needs to charge a payer in USDC or USDT, and the payer needs to know exactly what to
send, where, on which network, and what is happening with the payment. This feature delivers the
first complete path: the merchant creates a pay-in order, shares a payment link, and the payer
follows the order until it is `SETTLED`.

The blockchain and the Pay-in service are simulated and advance step by step on request. The
interface only displays what the backend reports; it never decides states, balances or
confirmations. This feature also sets the foundations (contract, amounts, session, shared
components, quality checks) that later features build on.

## Glossary

- **Order** — a pay-in order: a request to collect an exact amount of one asset on one network.
- **Merchant** — the authenticated user who creates orders.
- **Payer** — the person who opens the payment link. Not authenticated.
- **BFF** — the backend that serves the web application and owns every order state.
- **Minor units** — the smallest indivisible unit of an asset, as an integer. With 6 decimals,
  `125.50` is `125500000`.
- **Payment link** — the URL `/pay/:token`, where the token is random and grants read access only.
- **Reference** — a public order identifier that is safe to show to the payer and to support.
- **Version** — an integer that increases with every change to an order.
- **Simulator** — the component that replaces the Pay-in service and the blockchain.

## Requirements

### Requirement 1 — Merchant session

**User story:** As a merchant, I want to enter the console with a session, so that only I can
create orders on my behalf.

**Acceptance criteria:**

1.1. WHEN the merchant activates "Entrar como comercio demo" THE SYSTEM SHALL start a session and
     open the order form.
1.2. THE SYSTEM SHALL carry the session in a cookie marked `HttpOnly`, `Secure` and
     `SameSite=Lax`.
1.3. IF a visitor without a session opens the order form THEN THE SYSTEM SHALL redirect them to
     the login page.
1.4. IF a request that needs a session arrives without a valid one THEN THE SYSTEM SHALL reject it
     with HTTP 401 and code `UNAUTHENTICATED`.
1.5. IF a state-changing browser request arrives without a valid XSRF token THEN THE SYSTEM SHALL
     reject it with HTTP 403 and code `CSRF_INVALID`.
1.6. WHEN the merchant logs out THE SYSTEM SHALL invalidate the session.
1.7. THE SYSTEM SHALL NOT store session data or tokens in `localStorage`.

### Requirement 2 — Asset and network catalog

**User story:** As a merchant, I want to choose only supported combinations, so that I cannot
create an order that is impossible to pay.

**Acceptance criteria:**

2.1. THE SYSTEM SHALL offer USDC and USDT, each on ETHEREUM and POLYGON.
2.2. THE SYSTEM SHALL obtain assets, networks, decimals and required confirmations from the BFF.
2.3. WHEN the merchant selects an asset THE SYSTEM SHALL offer only the networks supported by that
     asset.
2.4. WHEN the merchant changes the asset and the selected network is not supported by it THE
     SYSTEM SHALL clear the selected network.
2.5. THE SYSTEM SHALL require 12 confirmations on ETHEREUM and 5 on POLYGON.
2.6. IF the catalog cannot be loaded THEN THE SYSTEM SHALL show an error with a retry action and
     keep the form from being submitted.

### Requirement 3 — Amount precision

**User story:** As a merchant or payer, I want amounts to be exact, so that no money is lost or
misrepresented.

**Acceptance criteria:**

3.1. WHEN the merchant enters a valid amount THE SYSTEM SHALL convert it to minor units exactly,
     for assets with 6, 7 and 18 decimals.
3.2. IF an amount has more decimal places than the asset allows, trailing zeros included, THEN THE
     SYSTEM SHALL reject it without rounding or truncating.
3.3. IF an amount is empty, zero, negative, in exponential notation, or uses a comma THEN THE
     SYSTEM SHALL reject it.
3.4. THE SYSTEM SHALL transmit amounts as strings of minor units.
3.5. THE SYSTEM SHALL display amounts in the format of a configurable locale, followed by the asset.
     The default format uses a decimal point and comma thousands separators (for example,
     `1,250.50 USDC`).
3.6. THE SYSTEM SHALL display every significant decimal and at least two decimal places.
3.7. WHEN the payer copies an amount THE SYSTEM SHALL copy it with a decimal point and without
     thousands separators (for example, `1250.50`).

### Requirement 4 — Order form

**User story:** As a merchant, I want a form that guides me, so that I can register an order
correctly the first time.

**Acceptance criteria:**

4.1. THE SYSTEM SHALL require client order identifier, amount, asset, network, country code, payer
     document type, payer document number, payer name or business name, and payer email.
4.2. THE SYSTEM SHALL accept as optional the description, expiration in minutes, webhook URL and
     declared source wallet address.
4.3. IF a required field is missing or a field has an invalid format THEN THE SYSTEM SHALL show a
     clear message associated with that field and not submit the form.
4.4. THE SYSTEM SHALL accept only ISO 3166-1 alpha-2 country codes.
4.5. IF the expiration is not an integer from 5 to 1440 THEN THE SYSTEM SHALL reject it.
4.6. WHERE no expiration is provided THE SYSTEM SHALL use 30 minutes.
4.7. IF the webhook URL is not a valid HTTPS URL THEN THE SYSTEM SHALL reject it.
4.8. IF the source wallet address is not a valid EVM address THEN THE SYSTEM SHALL reject it.
4.9. WHEN a submission fails validation THE SYSTEM SHALL move focus to the first invalid field.
4.10. THE SYSTEM SHALL offer `CC`, `CE`, `NIT` and `PASSPORT` as payer document types.
4.11. IF the client order identifier is not 1 to 64 letters, digits, hyphens or underscores THEN THE
      SYSTEM SHALL reject it.

### Requirement 5 — Order creation

**User story:** As a merchant, I want each order created exactly once, so that a retry or a double
click never charges my customer twice.

**Acceptance criteria:**

5.1. WHEN the BFF receives a valid creation request THE SYSTEM SHALL store the order as `CREATED`
     and return HTTP 201 with its payment link.
5.2. THE SYSTEM SHALL validate every rule of Requirements 3 and 4 in the BFF, regardless of browser
     validation.
5.3. IF the BFF finds invalid fields THEN THE SYSTEM SHALL return HTTP 400 with code
     `VALIDATION_ERROR` and one stable code per invalid field.
5.4. IF a creation request has no `Idempotency-Key`, or one longer than 255 characters, THEN THE
     SYSTEM SHALL reject it with HTTP 400 and code `VALIDATION_ERROR`.
5.5. WHEN a request repeats a used `Idempotency-Key` with the same data THE SYSTEM SHALL return HTTP
     200 with the original order and the same payment link.
5.6. IF a request repeats a used `Idempotency-Key` with different data THEN THE SYSTEM SHALL reject
     it with HTTP 409 and code `IDEMPOTENCY_KEY_REUSED`.
5.7. WHEN two requests with the same `Idempotency-Key` and data arrive simultaneously THE SYSTEM
     SHALL create only one order.
5.8. IF the client order identifier already exists for the merchant under another
     `Idempotency-Key` THEN THE SYSTEM SHALL reject the request with HTTP 409 and code
     `DUPLICATE_CLIENT_ORDER_ID`, and show "Ya existe una orden con ese identificador".
5.9. WHILE a creation request is in progress THE SYSTEM SHALL disable the submit action and ignore
     further submissions.
5.10. WHEN the merchant retries without changing the data THE SYSTEM SHALL reuse the same
      `Idempotency-Key`.
5.11. WHEN the merchant changes the data after a failed attempt THE SYSTEM SHALL use a new
      `Idempotency-Key`.
5.12. WHEN an order is created THE SYSTEM SHALL show its payment link with a copy action,
      and as a link that opens the payment page in another tab.
5.13. WHEN an order is created THE SYSTEM SHALL show its `payin_id` to the merchant with a copy
      action.

5.14. WHEN an order has been created THE SYSTEM SHALL offer an action to create another order, which
      opens an empty form.

### Requirement 6 — Payment link

**User story:** As a merchant, I want a link that cannot be guessed and reveals nothing private, so
that I can share it safely.

**Acceptance criteria:**

6.1. THE SYSTEM SHALL generate each link token with a cryptographically secure random source,
     independent of every other order identifier.
6.2. WHEN a valid link is opened THE SYSTEM SHALL show the order without requiring a session.
6.3. IF the token does not exist THEN THE SYSTEM SHALL return HTTP 404 with code `PAYIN_NOT_FOUND`
     and show "Este enlace no es válido".
6.4. THE SYSTEM SHALL NOT include payer personal data, `payin_id` or `client_order_id` in the
     payment page or its API response.
6.5. THE SYSTEM SHALL NOT write the link token to logs, traces or error records.
6.6. THE SYSTEM SHALL serve the payment page with `Referrer-Policy: no-referrer`.

### Requirement 7 — Payment page by state

**User story:** As a payer, I want to see what to send and the real state of my payment, so that I
pay correctly and never assume it is complete too early.

**Acceptance criteria:**

7.1. WHILE the order is `CREATED` THE SYSTEM SHALL indicate that the payment address is being
     prepared and show no address.
7.2. WHILE the order is `AWAITING_PAYMENT` THE SYSTEM SHALL show the exact amount, asset, network
     and full deposit address.
7.3. WHILE the order is `AWAITING_PAYMENT` THE SYSTEM SHALL offer actions to copy the amount and
     the address.
7.4. WHILE the order is `AWAITING_PAYMENT` THE SYSTEM SHALL warn that funds sent on another network
     or in another asset may be lost.
7.5. WHILE the order is `DETECTED` THE SYSTEM SHALL state that the transfer is not confirmed yet and
     show the current and required confirmations (for example, "5 de 12").
7.6. WHILE the order is `CONFIRMED` THE SYSTEM SHALL state that the network confirmed the payment
     and that crediting the merchant is pending.
7.7. WHILE the order is `SETTLED` THE SYSTEM SHALL state that the payment is complete and show its
     summary.
7.8. THE SYSTEM SHALL present only `SETTLED` as a completed payment.
7.9. WHERE a transaction exists THE SYSTEM SHALL show its hash with a link to the block explorer of
     the network.
7.10. WHILE the order is `EXPIRED`, `ON_HOLD` or `FAILED` THE SYSTEM SHALL show the state indicator,
      a basic message and the reference.
7.11. THE SYSTEM SHALL represent each of the 8 states with text, icon and color as defined in
      `docs/diagramas.md`.
7.12. THE SYSTEM SHALL state on the payment page that it is a test environment and that the
      transaction is simulated.

### Requirement 8 — State updates by polling

**User story:** As a payer, I want the page to update by itself, so that I do not need to reload it.

**Acceptance criteria:**

8.1. WHILE the payment page is open and the order is neither `SETTLED` nor `FAILED` THE SYSTEM SHALL
     request the order state every 3 seconds.
8.2. WHEN the order reaches `SETTLED` or `FAILED` THE SYSTEM SHALL stop polling.
8.3. WHEN the payer leaves the page THE SYSTEM SHALL stop polling.
8.4. IF a response has a version equal to or lower than the displayed one THEN THE SYSTEM SHALL
     leave the displayed order unchanged.
8.5. IF a polling request fails THEN THE SYSTEM SHALL keep the last known state, warn that it may be
     outdated, and keep polling.
8.6. WHEN a polling request succeeds after a failure THE SYSTEM SHALL remove the warning.

### Requirement 9 — Step-by-step simulator

**User story:** As an evaluator, I want to trigger each step of a payment, so that I can reproduce
the flow predictably.

**Acceptance criteria:**

9.1. WHERE the development profile is active THE SYSTEM SHALL expose an endpoint that applies one
     simulator event to one order.
9.2. WHERE the development profile is not active THE SYSTEM SHALL NOT expose the simulator endpoint.
9.3. WHEN `ASSIGN_ADDRESS` is applied to a `CREATED` order THE SYSTEM SHALL assign a deposit address
     and change it to `AWAITING_PAYMENT`.
9.4. WHEN an address is assigned THE SYSTEM SHALL set the expiration time counting from that moment.
9.5. WHEN `DETECT_PAYMENT` is applied to an `AWAITING_PAYMENT` order THE SYSTEM SHALL record a
     transaction for the exact amount and change the order to `DETECTED`.
9.6. WHEN `ADD_CONFIRMATIONS` is applied to a `DETECTED` order THE SYSTEM SHALL increase its
     confirmations by the given count, up to the required number.
9.7. WHEN the required confirmations are reached THE SYSTEM SHALL change the order to `CONFIRMED`.
9.8. WHEN `SETTLE` is applied to a `CONFIRMED` order THE SYSTEM SHALL change it to `SETTLED`.
9.9. IF an event does not apply to the current state THEN THE SYSTEM SHALL leave the order unchanged
     and return HTTP 409 with code `INVALID_TRANSITION`.
9.10. WHEN an order changes THE SYSTEM SHALL increase its version.
9.11. WHEN an order changes state THE SYSTEM SHALL record the new state and its time in the order
      history.
9.12. THE SYSTEM SHALL accept simulator requests without a session or an XSRF token, and only in the
      development profile (see 9.2).
9.13. WHEN the evaluator runs the provided script THE SYSTEM SHALL take an order through every step
      up to `SETTLED`.

### Requirement 10 — Error handling and tracing

**User story:** As a user, I want understandable errors, and as an operator, I want to trace them,
so that problems can be resolved without exposing internals.

**Acceptance criteria:**

10.1. IF a request fails THEN THE SYSTEM SHALL respond with a stable `code` and a `trace_id`.
10.2. THE SYSTEM SHALL translate each error code into a clear Spanish message without internal
      details.
10.3. IF order creation fails because of a network or internal error THEN THE SYSTEM SHALL keep the
      entered data and offer a retry.
10.4. THE SYSTEM SHALL send a `traceparent` header with every request from the web application to
      the BFF.
10.5. THE SYSTEM SHALL include the trace identifier of the request in BFF logs.
10.6. IF an unhandled error occurs in the web application THEN THE SYSTEM SHALL record it through a
      global error handler.
10.7. THE SYSTEM SHALL NOT include personal data in logs or error records.

### Requirement 11 — Accessibility and responsive design

**User story:** As a person using a keyboard, a screen reader or a phone, I want the same
information and actions, so that I can create or follow a payment without help.

**Acceptance criteria:**

11.1. THE SYSTEM SHALL allow every action to be completed with the keyboard, with visible focus.
11.2. THE SYSTEM SHALL produce no automated accessibility violations (axe, WCAG 2.2 AA rules) on the
      login, order form and payment pages.
11.3. WHEN the order state changes THE SYSTEM SHALL announce the new state to screen readers.
11.4. WHILE the state remains the same THE SYSTEM SHALL NOT repeat the announcement on each poll.
11.5. WHEN content is copied THE SYSTEM SHALL confirm it visually and to screen readers.
11.6. THE SYSTEM SHALL show the payment page without horizontal scrolling at a width of 320 px.

### Requirement 12 — Shared component documentation

**User story:** As a developer, I want the shared components documented with all their variants, so
that every screen represents payments consistently.

**Acceptance criteria:**

12.1. THE SYSTEM SHALL provide shared components for amount, order state, address or hash, and
      confirmation progress.
12.2. THE SYSTEM SHALL document each shared component in Storybook with all its variants.
12.3. THE SYSTEM SHALL include all 8 states in the order state documentation.
12.4. WHERE a network requires a single confirmation THE SYSTEM SHALL show an adapted message instead
      of a count.

## Out of scope

- Server-Sent Events, automatic reconnection and backoff (feature 2).
- Duplicate or out-of-order events, reorg, expiration, and insufficient, excess or late payments
  (feature 2).
- Countdown, QR code, and full page content for `EXPIRED`, `ON_HOLD` and `FAILED` (feature 2).
- Order list, filters, order detail, exceptions tray and balances (feature 3).
- Web Vitals capture and the final accessibility and security review (feature 4).
- The Stellar network (USDC only, 7 decimals) and the destination memo on the payment page
  (feature 2).
- Sending webhook notifications; the URL is only validated and stored.
- Private keys, wallet connections, and signing or sending transactions.
