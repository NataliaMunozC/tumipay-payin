# Design — Quality Closing (`cierre-calidad`)

**Status:** Approved (2026-12-30)
**Requirements:** ./requirements.md

- **`core/web-vitals.ts`:** `provideWebVitals()` starts the capture with the application. It uses the library
  `web-vitals`, with an exact version, because the rules of INP and CLS are hard to measure by hand. Dependency
  approved by the user on 2026-12-30.
- **Output:** `console.info`, one JSON text: `{"metric":"LCP","value":812.5,"rating":"good","route":"/pay/:token"}`.
  Same idea as `AppErrorHandler`, with which it shares the function that gives the route pattern.
- **Limit:** this is a single page application. INP and CLS measure the whole visit and are ready when the page is
  hidden, so their route is the last one.
- **Headers:** in `serve.options.headers` of `angular.json`, the only place that serves the pages today.

  ```
  default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  ```

  `'unsafe-inline'` is only for styles, which the development server inserts. In production it is not needed.
- **Production build:** `inlineCritical: false`, because the critical CSS that Angular inserts needs an inline script.

| Criterion | Test |
|---|---|
| 1.1–1.4 | `web-vitals.spec.ts`, with the real configuration of the application |
| 2.1–2.3 | `e2e/seguridad.spec.ts` |
| 2.4 | Checked by hand against the production build |
