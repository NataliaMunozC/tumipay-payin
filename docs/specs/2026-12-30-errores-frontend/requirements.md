# Requirements — Frontend Errors (`errores-frontend`)

**Status:** Approved (2026-12-30), as one design with `design.md`
**Date:** 2026-12-30
**Author:** NataliaMunozC

## Introduction

`AppErrorHandler` writes unhandled errors only to the console of each browser, so nobody in the team sees them. The
BFF will receive them and write them to its log.

### Requirement 1 — Receiving errors

1.1. WHEN the BFF receives a valid error THE SYSTEM SHALL write one line to its log with the name, code, trace
     identifier and route of the error, and answer 204 without a body.
1.2. THE SYSTEM SHALL accept errors without a session, because the payment page has none.
1.3. IF the request has no valid XSRF token THEN THE SYSTEM SHALL answer 403 `CSRF_INVALID` and log no error.
1.4. IF a field is missing, malformed or too long, or the route is not one of the application, THEN THE SYSTEM SHALL
     answer 400 `VALIDATION_ERROR` with the invalid fields, and never write the received values.

### Requirement 2 — Sending errors

2.1. WHEN an unhandled error occurs THE SYSTEM SHALL send to the BFF the same data that it writes to the console, and
     keep writing it to the console.
2.2. THE SYSTEM SHALL never send the message, the stack, the cause, the URL, the link token or data of the payer.
2.3. THE SYSTEM SHALL send at most 10 errors per visit, counted from each load of the page.
2.4. IF sending fails THEN THE SYSTEM SHALL neither retry nor record that failure as another error.

## Out of scope

- Limits per origin and of the size of the request: they belong to the proxy in front of the BFF.
- Errors before the application starts, or before the first answer of the BFF, which brings the XSRF token: they stay
  in the console.
- Sending the Web Vitals. Storage, dashboards and alerts.
