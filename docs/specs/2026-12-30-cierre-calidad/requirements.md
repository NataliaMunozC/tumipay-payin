# Requirements — Quality Closing (`cierre-calidad`)

**Status:** Approved (2026-12-30), as one design with `design.md`
**Date:** 2026-12-30
**Author:** NataliaMunozC

## Introduction

IT-TEST-005 asks to capture Web Vitals in the code and to configure security headers. Both were pending.

### Requirement 1 — Web Vitals

1.1. THE SYSTEM SHALL capture LCP, INP and CLS on the payment page and on the console.
1.2. WHEN a metric is ready THE SYSTEM SHALL write it as one JSON text with its name, value, rating and route.
1.3. THE SYSTEM SHALL write the route as a pattern, such as `/pay/:token`, never the URL, the link token or data of
     the payer.
1.4. THE SYSTEM SHALL give LCP the first route of the visit, and INP and CLS the route that is open when they are
     reported.

### Requirement 2 — Security headers

2.1. THE SYSTEM SHALL serve its pages with a Content-Security-Policy that allows only its own resources, no inline
     scripts, no plugins and no embedding in other pages.
2.2. THE SYSTEM SHALL serve its pages with `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.
2.3. THE SYSTEM SHALL work on the login, the console and the payment page without violating its own policy.
2.4. THE SYSTEM SHALL produce a production build that works with the same policy without inline styles, and the README
     SHALL give that policy.

## Out of scope

- Sending the metrics to a server, dashboards and alerts: described in the observability document.
- A production web server.
