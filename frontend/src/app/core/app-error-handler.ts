import { ErrorHandler, inject, Injectable, Injector } from '@angular/core';
import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { ApiError } from './api-error';

/** As in the BFF logs, for errors that happen before any route is open. */
const UNKNOWN_ROUTE = 'UNKNOWN';

/**
 * Records the errors that nobody handled. In production this is the place to send them to a tool
 * such as Sentry.
 */
@Injectable()
export class AppErrorHandler implements ErrorHandler {
  private readonly injector = inject(Injector);

  handleError(error: unknown): void {
    // Requested late, because the router itself needs the error handler.
    recordError(error, routePattern(this.injector.get(Router).routerState.snapshot.root));
  }
}

/**
 * Writes only what cannot hold the link token or data of the payer. The message, the stack and the
 * cause may quote them.
 */
export function recordError(error: unknown, route = UNKNOWN_ROUTE): void {
  const record = {
    // Anything can be thrown, and the `name` of another object could be the one of a person.
    name: error instanceof Error ? error.name : 'UnknownError',
    code: safeCode(error),
    trace_id: error instanceof ApiError ? error.traceId : null,
    route,
  };
  console.error(JSON.stringify(record));
}

/** The stable code of the BFF, or the number that identifies an Angular error. */
function safeCode(error: unknown): string | number | null {
  if (error instanceof ApiError) {
    return error.code;
  }
  return error instanceof Error && 'code' in error && typeof error.code === 'number'
    ? error.code
    : null;
}

/** For example `/pay/:token`, never the current URL. */
function routePattern(root: ActivatedRouteSnapshot): string {
  const paths: string[] = [];
  for (let route = root.firstChild; route; route = route.firstChild) {
    if (route.routeConfig?.path) {
      paths.push(route.routeConfig.path);
    }
  }
  return root.firstChild ? `/${paths.join('/')}` : UNKNOWN_ROUTE;
}
