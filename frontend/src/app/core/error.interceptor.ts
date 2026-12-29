import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { Error as ErrorBody } from '../data-access/api/models/error';
import { ApiError } from './api-error';

/** Code of a failure that the BFF did not describe, such as a lost connection. */
const UNKNOWN_ERROR = 'UNKNOWN_ERROR';

/** Turns every HTTP failure into an {@link ApiError}. A 401 opens the login page. */
export const errorInterceptor: HttpInterceptorFn = (request, next) => {
  const router = inject(Router);

  return next(request).pipe(
    catchError((failure: HttpErrorResponse) => {
      if (failure.status === 401) {
        void router.navigate(['/login']);
      }
      return throwError(() => toApiError(failure, request));
    }),
  );
};

function toApiError(failure: HttpErrorResponse, request: HttpRequest<unknown>): ApiError {
  const body = readBody(failure.error);
  if (typeof body?.code === 'string' && typeof body.trace_id === 'string') {
    return new ApiError(body.code, body.trace_id, body.field_errors);
  }
  // `traceInterceptor` runs before, so the request carries the id that was sent.
  const sentTraceId = request.headers.get('traceparent')?.split('-')[1];
  return new ApiError(UNKNOWN_ERROR, sentTraceId ?? '');
}

/** A request that reads text gets its error body unparsed. */
function readBody(body: unknown): Partial<ErrorBody> | null {
  if (typeof body !== 'string') {
    return body as Partial<ErrorBody> | null;
  }
  try {
    return JSON.parse(body) as Partial<ErrorBody> | null;
  } catch {
    return null;
  }
}
