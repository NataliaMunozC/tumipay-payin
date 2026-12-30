# Requirements — Merchant Console (`consola`)

**Status:** Approved (2026-12-30)
**Date:** 2026-12-30
**Author:** NataliaMunozC

## Introduction

The merchant can create orders but cannot follow them. This feature adds the console: a list with
filters, the detail of an order in real time, the orders under review and the balance of each asset.
The backend still decides every state and balance; the console only shows them.

## Glossary

Terms of the previous specs keep their meaning.

- **Ledger** — the record of money movements. Entries are added, never edited or deleted.
- **Credit / reversal** — the entry that adds a settled order, and the one that takes it back.
- **Console views** — the list, the detail, the exceptions tray and the balances.

## Requirements

### Requirement 1 — Ledger and balances

**User story:** As a merchant, I want my balance per asset, so that I know what has been credited.

1.1. WHEN an order changes to `SETTLED` THE SYSTEM SHALL record one credit for the order amount.
1.2. WHEN a reorg affects a `SETTLED` order THE SYSTEM SHALL record one reversal for the same amount.
1.3. THE SYSTEM SHALL store the entry and the change of state together: both or neither.
1.4. THE SYSTEM SHALL NOT record two credits or two reversals for the same order.
1.5. THE SYSTEM SHALL report the balance of each asset as its credits minus its reversals.
1.6. WHERE an asset of the catalog has no entries THE SYSTEM SHALL report a balance of zero.
1.7. IF an asset of the catalog has networks with different decimals THEN THE SYSTEM SHALL fail to start,
     with a message that names the asset.
1.8. THE SYSTEM SHALL show the exact balances that the backend reports, without calculating them in the
     browser.

### Requirement 2 — Order list

**User story:** As a merchant, I want to see my orders, so that I can monitor my charges.

2.1. THE SYSTEM SHALL show for each order: `payin_id`, `client_order_id`, amount, asset, network, state,
     confirmations and creation date.
2.2. THE SYSTEM SHALL sort the orders by creation date and then by `payin_id`, the newest first.
2.3. THE SYSTEM SHALL show 20 orders per page, with links to the next and previous pages when they exist.
2.4. WHILE the merchant moves through the pages THE SYSTEM SHALL NOT repeat or skip an order, even if new
     orders are created meanwhile or the order that marks the position stops matching the filters. This
     holds in both directions.
2.5. WHEN the merchant activates "Actualizar" THE SYSTEM SHALL request the same page again.
2.6. THE SYSTEM SHALL link each order to its detail.
2.7. IF the order that marks the position does not exist THEN THE SYSTEM SHALL go to the first page, with
     the same filters.

### Requirement 3 — Filters

**User story:** As a merchant, I want to filter and search my orders, so that I can find one quickly.

3.1. THE SYSTEM SHALL filter by state, asset, network and date range; an order must match all of them.
3.2. WHEN the merchant searches for a text THE SYSTEM SHALL return the orders whose `payin_id`,
     `client_order_id`, reference or `tx_hash` is exactly that text, including reverted transactions.
     `payin_id` and `tx_hash` ignore upper and lower case. A text that matches nothing, such as "abc",
     returns an empty list, never an error, and an order is never repeated in the result.
3.3. THE SYSTEM SHALL keep the filters and the page in the URL, so that reloading, sharing the link or
     using the back button restores them.
3.4. WHEN a filter changes THE SYSTEM SHALL return to the first page.
3.5. THE SYSTEM SHALL interpret each day in the time zone of the browser and send it as UTC instants,
     with the start included and the end excluded. An order created at 8 pm in Bogotá belongs to that
     day in Bogotá, although in UTC it is already the next one.
3.6. IF the start day is after the end day THEN THE SYSTEM SHALL show an error in the field and not
     send the request.
3.7. IF the URL has an invalid value THEN THE SYSTEM SHALL ignore that value and apply the others.
3.8. IF the BFF receives an invalid filter THEN THE SYSTEM SHALL reject it with `VALIDATION_ERROR`.

### Requirement 4 — Order detail

**User story:** As a merchant, I want everything about one order, so that I can answer a question or
contact support.

4.1. THE SYSTEM SHALL show the state, amount, asset, network, confirmations, dates, deposit address and
     payment link of the order.
4.2. THE SYSTEM SHALL show every state that the order has had, with its date, in order.
4.3. THE SYSTEM SHALL show every transaction with its hash, block, confirmations, received amount, source
     address and explorer link, and mark the reverted ones.
4.4. THE SYSTEM SHALL show, with a copy button, the support references: reference, `payin_id` and
     `client_order_id`.
4.5. WHERE the order is `ON_HOLD` THE SYSTEM SHALL show its reason.
4.6. THE SYSTEM SHALL NOT send any personal data of the payer to the browser, including the name.
4.7. IF the order does not exist or belongs to another merchant THEN THE SYSTEM SHALL answer
     `PAYIN_NOT_FOUND` in both cases, and the page SHALL say that the order was not found.

### Requirement 5 — Exceptions tray

**User story:** As a merchant, I want to see the orders under review, so that I can act on them.

5.1. THE SYSTEM SHALL list only the `ON_HOLD` orders, each with its reason.
5.2. THE SYSTEM SHALL apply to the tray the order, pagination and "Actualizar" of Requirement 2.

### Requirement 6 — Detail in real time

**User story:** As a merchant, I want the detail to follow the order, so that I do not have to reload.

6.1. WHEN an order changes THE SYSTEM SHALL update its open detail without a reload.
6.2. WHEN the channel reports a new version THE SYSTEM SHALL request the detail from the BFF again.
6.3. THE SYSTEM SHALL discard any version equal to or lower than the one shown.
6.4. WHILE the channel is down THE SYSTEM SHALL request the detail every 3 seconds and retry the channel
     with increasing waits.
6.5. THE SYSTEM SHALL open the channel only for the merchant that owns the order.
6.6. WHEN the merchant leaves the detail THE SYSTEM SHALL close the channel and stop the requests.
6.7. WHEN the state changes THE SYSTEM SHALL announce the new state to screen readers.

### Requirement 7 — Session and navigation

**User story:** As a merchant, I want to move between the screens, so that I can work without typing
addresses.

7.1. IF a visitor without a session opens a console screen THEN THE SYSTEM SHALL redirect them to the
     login.
7.2. THE SYSTEM SHALL return only data of the merchant of the session.
7.3. THE SYSTEM SHALL offer the same navigation and "Cerrar sesión" on every console screen, and mark the
     current one.
7.4. WHEN the merchant goes to another screen THE SYSTEM SHALL move the focus to its heading.

### Requirement 8 — States of the views and accessibility

**User story:** As a merchant, I want to know whether what I see is complete and current, so that I do
not decide on wrong data.

8.1. WHILE the first request is pending THE SYSTEM SHALL show that the view is loading.
8.2. WHERE there are no results THE SYSTEM SHALL tell apart "no orders yet", "no order matches the
     filters" and "no orders under review".
8.3. IF a request fails and there are no data for it THEN THE SYSTEM SHALL show an error with a retry.
8.4. IF a repeated request for the same data fails THEN THE SYSTEM SHALL keep the data and warn that they
     may be outdated.
8.5. IF the request for other filters or another page fails THEN THE SYSTEM SHALL NOT show the previous
     orders as if they were its result.
8.6. THE SYSTEM SHALL show when the list, the tray and the balances were last updated, with the time of
     the server.
8.7. THE SYSTEM SHALL allow every action with the keyboard, with visible focus, and produce no axe
     violations (WCAG 2.2 AA) in the console views.
8.8. THE SYSTEM SHALL show the console at 320 px without horizontal scroll of the page. The
     table scrolls inside its own container, which can be focused and scrolled with the keyboard.

## Out of scope

- Resolving orders under review, exporting, sorting by column, roles and several merchants.
- Real time in the list, the tray and the balances.
- Total number of orders and jumping to a page number.
- Payer data in the console.
- Movements of the ledger as a screen.
