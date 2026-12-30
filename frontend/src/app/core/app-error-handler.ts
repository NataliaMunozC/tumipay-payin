import { ErrorHandler, inject, Injectable, Injector } from '@angular/core';
import { Router } from '@angular/router';
import { ClientError } from '../data-access/api/models/client-error';
import { ClientRoute } from '../data-access/api/models/client-route';
import { ClientErrorsService } from '../data-access/api/services/client-errors.service';
import { ApiError } from './api-error';
import { routePattern, UNKNOWN_ROUTE } from './route-pattern';

/** An error that repeats without end must not flood the BFF. */
const MAX_SENT_PER_VISIT = 10;

/** Records the errors that nobody handled in the console, and sends them to the log of the BFF. */
@Injectable()
export class AppErrorHandler implements ErrorHandler {
  private readonly injector = inject(Injector);
  private sent = 0;

  handleError(error: unknown): void {
    // Requested late, because the router itself needs the error handler.
    const route = routePattern(this.injector.get(Router).routerState.snapshot.root);
    this.send(recordError(error, route));
  }

  private send(record: ErrorRecord): void {
    if (this.sent >= MAX_SENT_PER_VISIT) {
      return;
    }
    this.sent++;
    const body: ClientError = {
      ...record,
      code: record.code === null ? null : String(record.code),
      // The BFF rejects a route that the contract does not have.
      route: record.route as ClientRoute,
    };
    // Without retries. A failure is ignored, because recording it would send another error.
    this.injector
      .get(ClientErrorsService)
      .reportClientError({ body })
      .subscribe({ error: () => undefined });
  }
}

interface ErrorRecord {
  name: string;
  code: string | number | null;
  trace_id: string | null;
  route: string;
}

/**
 * Writes only what cannot hold the link token or data of the payer. The message, the stack and the
 * cause may quote them.
 */
export function recordError(error: unknown, route = UNKNOWN_ROUTE): ErrorRecord {
  const record: ErrorRecord = {
    // Anything can be thrown, and the `name` of another object could be the one of a person.
    name: error instanceof Error ? error.name : 'UnknownError',
    code: safeCode(error),
    trace_id: error instanceof ApiError ? error.traceId || null : null,
    route,
  };
  console.error(JSON.stringify(record));
  return record;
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
