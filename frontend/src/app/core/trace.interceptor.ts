import { HttpInterceptorFn } from '@angular/common/http';

function randomHex(bytes: number): string {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(values, (value) => value.toString(16).padStart(2, '0')).join('');
}

/** Adds a W3C `traceparent`, so that a request can be followed in the BFF logs. */
export const traceInterceptor: HttpInterceptorFn = (request, next) =>
  next(
    request.clone({ setHeaders: { traceparent: `00-${randomHex(16)}-${randomHex(8)}-01` } }),
  );
