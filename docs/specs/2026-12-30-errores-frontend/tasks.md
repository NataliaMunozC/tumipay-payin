# Tasks — Frontend Errors (`errores-frontend`)

**Status:** Approved (2026-12-30). One task, because the change is small.

### T1 — Send unhandled errors to the BFF

- **Status:** `[x]`
- **Traces to:** 1.1–1.4, 2.1–2.4

**TDD plan:**

1. **Contract:** `contracts/openapi.yaml`, and `npm run api:generate`.
2. **Test (red):** `ClientErrorIT` and `app-error-handler.spec.ts`.
3. **Implement (green):** `ClientErrorController`, `SecurityConfig` and `AppErrorHandler`.
4. **Verify:** `npm run typecheck`, `npm test`, `npm run lint`, `npm run test:e2e` and a check in the browser.
5. **Close:** `feat: send frontend errors to the BFF`

**Decision log:**

- The test of errors outside Angular now replaces the network, because the handler sends requests.
- An empty trace id, of a request that had none, is recorded as null.
- In the browser, errors thrown before the first answer of the BFF got 403, because the XSRF token comes with it. It is
  the limit already declared in "Out of scope". They use up the 10 of the visit too.
- `npm run dev` shows the message of the browser errors in the terminal. Vite does it, only in development.
- After the review, `ClientErrorIT` reads the routes from the contract, so the list of the BFF cannot fall behind.

**Outcome:** Done on 2026-12-30, verified by `task-verifier` (PASS on 1.1–1.4 and 2.1–2.4; the 12 faults injected in a
copy were detected). 535 frontend tests, 21 of the scripts, and 198 unit and 226 integration tests of the BFF pass, and
the e2e suite passes 16/16. In the browser, of 12 errors thrown in the payment page, 10 reached the log, without their
message or the link token.
