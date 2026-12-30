# E2E test report — flujo-minimo-payin

Spec: `docs/specs/2026-12-28-flujo-minimo-payin/` · Plan: `e2e-tests-plan.md` · Suite: `e2e/flujo-minimo-payin.spec.ts`
Produced by the `healer` subagent — diagnosis only, no code was modified.

## Verdict

**GREEN** — the 3 cases pass in both projects, and no false green was found.

## Run

```
npm run test:e2e → 6 passed / 0 failed (56.0s)
desktop: case 1 (25.0s), case 2 (1.5s), case 3 (1.1s)
mobile-320: case 1 (24.6s), case 2 (1.5s), case 3 (1.1s)
```

- The suite ran once, on 2026-12-29, against the app that was already running. No flaky result was seen.
- The unit and integration suites were not run here. The caller reported them green on this same code.
- The Playwright MCP was not available. The manual checks used throwaway scripts with the Playwright library
  and altered copies of the spec, all outside the repository, on desktop only.

## Case by case

### Case 1 — Create an order and follow its payment to the end · PASS · —

- **Traces to:** 1.1, 1.3, 3.5, 4.1, 4.2, 5.1, 5.12, 5.13, 6.2, 6.4, 7.1–7.9, 7.12, 9.13, 11.1, 11.2, 11.6
- **Observed:** the five states appear in order, up to "Pago completado", and the script ends with code 0.
- **Expected:** the same.
- **Diagnosis:** the assertions prove the flow.
  - **Keyboard:** login, every form field and the submission use only Tab, typing and Enter. There is no
    `click`, `fill` or `focus` in those steps. The payment link is then opened with a click; the plan does not ask for the
    keyboard there.
  - **Visible focus:** the check can fail. The login and submit buttons have no outline or shadow without focus; with
    focus, the login button has a solid 2px outline.
  - **Order, without a reload:** the test compares the exact list of states recorded in the page. A copy of the test with
    a reload added failed, because the first two states were missing from the list.
  - **axe:** the contrast rule ran on every screen of the case, with no violation and no undecided element. With a bad
    contrast added on purpose to the login page, axe reported it.
- **Reproduced manually:** yes. Same states. The payment link, opened with Enter, and both copy buttons, reached
  with Tab, have a visible focus. The payment API response had none of the private values.
- **Recommended fix:** none.

### Case 2 — An invalid order is explained and never sent · PASS · —

- **Traces to:** 3.2, 4.3, 4.9, 11.1, 11.2
- **Observed:** both errors are associated with their fields, the focus goes to "Monto", its value is kept and nothing is
  sent. After the correction there is one `POST`, with `amount` equal to the string `"10123456"`.
- **Expected:** the same.
- **Diagnosis:** the second submission proves that those errors were what blocked the first one.
- **Reproduced manually:** no. The test passes and reading it left no doubt.
- **Recommended fix:** none.

### Case 3 — A lost response does not create the order twice · PASS · —

- **Traces to:** 5.5, 5.9, 5.10, 10.2, 10.3
- **Observed:** the first request gets 201 from the real BFF and its response is dropped. The retry gets 200, with the
  same key, `payin_id` and link.
- **Expected:** the same.
- **Diagnosis:** the order existed before the retry: the test waits for the 201 of the BFF before it lets the
  browser see the failure. The second click happens while the request is held, and only one request is counted.
- **Reproduced manually:** yes, with a copy of the test that changes the key of the retry on its way to the BFF. It failed
  with 409 instead of 200, so the BFF already had the order.
- **Recommended fix:** none.

## False greens

None. Three criteria are proven only in part here, and tests with their IDs exist in the unit or integration suites:

- **4.1:** the case fills every required field, but does not leave one empty.
- **6.4:** the case reads the page, not the API response.
- **11.1:** the case does not use the copy buttons or the payment link with the keyboard.

## Blocked / not verifiable

- What a screen reader really says needs a person.
- Requirement 8 (polling) was replaced by Server-Sent Events in feature 2, an approved change.

## For the user

One optional improvement. In `app-address-display` the label is a plain paragraph, not associated with its value.

- **Opinion:** improvement, not a defect. 11.1 is about the keyboard and 11.2 asks for no axe violations, and both are met.
  The label is read just before the value, and the copy button includes it in its name.
- **Why improve it:** the payment page already shows the amount and the network with `dl`, `dt` and `dd`. The same
  structure in `frontend/src/app/shared/ui/address-display.ts` would state the relation and be consistent.
- **If it is done:** first a unit test that finds the value by its label. Then `generate-tests` can replace the
  CSS locator `labelledValue`.
