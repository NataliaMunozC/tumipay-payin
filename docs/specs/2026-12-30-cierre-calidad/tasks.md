# Tasks — Quality Closing (`cierre-calidad`)

**Status:** Approved (2026-12-30). One task, by decision of the user.

### T1 — Web Vitals and security headers

- **Status:** `[x]`
- **Traces to:** 1.1–1.4, 2.1–2.4

**TDD plan:**

1. **Test (red):** `web-vitals.spec.ts`; and `e2e/seguridad.spec.ts`, written by `generate-tests`, which opens the login,
   the console and the payment page, checks the headers and finds no violation of the policy.
2. **Implement (green):** `core/web-vitals.ts`, the headers and `inlineCritical: false`. README and ADR 0006.
3. **Verify:** `npm run typecheck`, `npm test`, `npm run lint`, `npm run test:e2e` and the production build with the
   strict policy.
4. **Close:** `feat(web): capture web vitals and add security headers`

**Decision log:**

- The route pattern moved from `app-error-handler.ts` to `route-pattern.ts`, because both records use it.
- The unit test replaces the library, because jsdom has no metrics. The real one was checked in the browser, so no
  automated test would notice if it stopped measuring.

**Outcome:** Done on 2026-12-30, verified by `task-verifier` (PASS). LCP, INP and CLS are written with the route
pattern and without the link token, also in a real browser. The pages are served with the policy, and
`e2e/seguridad.spec.ts`, which failed before the headers, passes. 525 frontend tests, 21 of the scripts, and 198 unit
and 202 integration tests of the BFF pass, and the e2e suite passes 16/16. The production build worked with the strict
policy from the login to the payment page, with its QR and its updates, without violations. Of 6 faults injected in a
copy, 5 were detected; the other one is the limit noted above.
