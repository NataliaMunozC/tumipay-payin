# E2E test report — consola

Spec: `docs/specs/2026-12-30-consola/` · Plan: `e2e-tests-plan.md` · Suite: `e2e/consola.spec.ts`, with
`e2e/flujo-minimo-payin.spec.ts` as regression
Produced by the `healer` subagent — diagnosis only, no code was modified.

## Verdict

**GREEN** — 12 of 12 pass in one run, and the assertions prove the expected results of the plan. No test or code defect.

## Run

2026-12-30, 13:01 (Bogotá), against the app that was already running.

```
npm run test:e2e → 12 passed / 0 failed / 0 flaky / 0 skipped (1.5m)

desktop     consola  case 1 (10.6s)  case 2 (2.5s)  case 3 (3.2s)
desktop     flujo    case 1 (25.1s)  case 2 (1.6s)  case 3 (1.2s)
mobile-320  consola  case 1 (10.2s)  case 2 (2.2s)  case 3 (3.0s)
mobile-320  flujo    case 1 (27.0s)  case 2 (1.8s)  case 3 (1.2s)
```

The suite ran once: nothing failed or looked dependent on timing.

## Case by case

### Case 1 — Find an order, follow it live and see its balance · PASS · —

- **Traces to:** 1.1, 1.8, 2.1, 2.6, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 4.6, 6.1, 7.1, 7.3, 7.4, 8.6, 8.7, 8.8
- **Observed:** every expected result of the plan was met in both projects.
- **Why the assertions are not vacuous:**
  - *Balance:* read from the screen before and after, as `BigInt` with 18 decimals, and compared for equality with
    `before + 1250.50`. An unexpected text throws. No credit, a double credit or a rounded amount would fail.
  - *Without a reload:* a mark is left in `window` before the simulator starts and is checked after the last state. A
    reload would remove it.
  - *Filter kept after the reload:* exactly one row is required, in a database that has other orders.
  - *History:* `toHaveText` with a list requires the exact number and order of the entries.
- **Reproduced manually:** partly. The credit, through the API: 17507.00 → 18757.50 USDC, exactly 1250.50.

### Case 2 — Lost connection · PASS · —

- **Traces to:** 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8
- **Observed:** every expected result of the plan was met in both projects.
- **Why the assertions are not vacuous:**
  - *Old orders disappear:* the same locators of the link and the table match while the data are outdated (step 2), and
    must be gone when other filters fail (step 3). An app that always kept the rows, or always removed them, would fail
    one of the two steps. The check waits for the error text first, so it does not pass during the loading.
  - *Same time:* the `datetime` attribute is compared too, with its fractions of a second, and not only the visible text.
  - *Absent texts:* the warning and "Actualizado:" were visible in the previous step.
- **Reproduced manually:** no. It passes, and `loadable.ts` matches: a failure keeps the data only for the same query.

### Case 3 — A settled payment that the network reverts · PASS · —

- **Traces to:** 1.2, 1.5, 4.2, 4.3, 4.5, 5.1, 6.1, 6.7, 8.7, 8.8
- **Observed:** every expected result of the plan was met in both projects.
- **Why the assertions are not vacuous:**
  - *Balance:* it must first rise by exactly 1250.50 and then be the initial one, so "nothing ever changed" fails.
  - *"Motivo" absent before the reorg:* the same locator must match after it.
  - *Live region:* the state is read inside `[aria-live="polite"]` of the detail page, before and after the change.
  - *Tray:* the number of rows "En revisión" must equal the number of rows, and the row of the order must exist.
- **Reproduced manually:** yes. With the detail open, a `REORG` changed the live region from "Pago completado" to
  "En revisión" in 37 ms. The region was the same DOM node, which is what a screen reader needs. In the 7 seconds before,
  the page had made one request for the detail, so the update came from the channel and not from polling. The balance
  returned to 17507.00 USDC.

### Regression — `flujo-minimo-payin.spec.ts` · PASS · —

The three cases still prove their criteria: list of states shown, body and number of the requests sent, and same order
after a lost response.

## Observation: "0 de 5" in the summary and "5 de 5" in the reverted transaction

**It contradicts no criterion. It is the behavior of the contract.** Reproduced: the API returns `confirmations: 0` for the
order and `confirmations: 5, reverted: true` for its transaction.

- **Order:** `contracts/openapi.yaml`, `PayinSummary` and `PayinDetail`, `confirmations`: "Those of the current transfer; 0
  if there is none or it was reverted." The BFF does it in `JdbcConsoleQueries`.
- **Transaction:** 4.3 asks for the confirmations of every transaction and a mark on the reverted ones. 3.4 of
  `2026-12-29-tiempo-real` keeps the transaction, marked as reverted. "5 de 5" is what it had before the reorg, and
  "Revertida por la red" is shown next to it.
- 4.1 only asks for the confirmations of the order; it does not say that both numbers must match.

A merchant could still find it confusing. A clearer label would be a change of the spec, not a fix.

## False greens

None. These limits do not block; the missing part is covered at another level:

| Limit of the e2e | Covered by |
|---|---|
| 4.6: checks the text of the page, not what the BFF sends | `PayinDetailIT`, "[F3 4.6] has exactly the fields of the contract, and no data of the payer" |
| 6.1: the 5-second wait would also accept the 3-second polling of 6.4, so it does not prove the channel | Manual reproduction above; `payin-detail.store.spec.ts` |
| 6.7: does not check that the live region is the same node | Manual reproduction above; `payin-detail.page.spec.ts`, "[F3 6.1] [F3 6.7]" |
| 2.1 (creation date), 4.1 (dates, address, link) and 4.3 (block, source address, confirmations) are in the titles, but those fields are not asserted. The plan does not ask for them either | `payins.page.spec.ts` "[F3 2.1]", `payin-detail.page.spec.ts` "[F3 4.1]" and "[F3 4.3]" |
| 8.6: only the time of the list and the balances, not of the tray | `exceptions.page.spec.ts`, "[F3 8.4] [F3 8.6]" |

These unit and integration tests were located, not run, in this invocation.

## Blocked / not verifiable

None. The manual reproduction left one more order in review in the local database. Its effect on the balance is zero.

## For the user

None required. Optional: decide whether a reverted transaction should say that its confirmations are the ones it had before
the reorg.
