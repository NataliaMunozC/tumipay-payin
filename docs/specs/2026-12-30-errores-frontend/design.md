# Design — Frontend Errors (`errores-frontend`)

**Status:** Approved (2026-12-30)
**Requirements:** ./requirements.md

- **Contract:** `POST /api/client-errors`, with the schema `ClientError`. Answers 204, 400, 403 or 500.

  | Field | Rule |
  |---|---|
  | `name` | Required. 1 to 64 letters |
  | `code` | Text or null. A stable code in capitals, or the number of an Angular error |
  | `trace_id` | 32 hexadecimal digits, or null |
  | `route` | Required. One of `ClientRoute`: the routes of the application, as patterns, or `UNKNOWN` |

- **BFF:** `ClientErrorController`, in `infrastructure/rest`. It has no domain or use case, because it only validates
  and logs. One `WARN` line, with `error_name`, `error_code`, `error_trace_id` and `page_route`. `trace_id` is already
  the one of the request that reports the error.
- **Security:** the route is public, like the login, and keeps the XSRF check. Every response of the BFF brings the
  token, also those of the payment page.
- **Browser:** `AppErrorHandler` writes to the console first, and then sends with the generated service. `HttpClient`
  adds the XSRF token by itself, which `sendBeacon` cannot do.
- **Routes:** a test compares the routes of the application with `ClientRoute`, so a new page cannot be forgotten.

| Criterion | Test |
|---|---|
| 1.1–1.4 | `ClientErrorIT`, over real HTTP; `OpenApiContractTest` |
| 2.1–2.4 | `app-error-handler.spec.ts`, with the real configuration of the application |
