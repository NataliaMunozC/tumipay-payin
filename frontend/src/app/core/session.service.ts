import { inject, Injectable, signal } from '@angular/core';
import { catchError, map, Observable, of, switchMap, tap, throwError } from 'rxjs';
import { Merchant } from '../data-access/api/models/merchant';
import { SessionService as SessionApi } from '../data-access/api/services/session.service';
import { ApiError } from './api-error';

/** The merchant session. Kept only in memory: the cookie that proves it is `HttpOnly`. */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(SessionApi);
  private readonly current = signal<Merchant | null>(null);

  readonly merchant = this.current.asReadonly();

  /** Reads the session from the BFF, which also delivers the XSRF cookie. */
  restore(): Observable<Merchant | null> {
    return this.api.getSession().pipe(
      catchError(ignoreUnauthenticated(null)),
      tap((merchant) => this.current.set(merchant)),
    );
  }

  login(): Observable<void> {
    // Before the POST, to have an XSRF token; after it, because the login replaces that token.
    return this.restore().pipe(
      switchMap(() => this.api.login()),
      switchMap(() => this.restore()),
      map(() => undefined),
    );
  }

  logout(): Observable<void> {
    return this.api.logout().pipe(
      // The session had already ended: the merchant is logged out all the same.
      catchError(ignoreUnauthenticated(undefined)),
      tap(() => this.current.set(null)),
    );
  }
}

function ignoreUnauthenticated<T>(fallback: T) {
  return (error: unknown): Observable<T> =>
    error instanceof ApiError && error.code === 'UNAUTHENTICATED'
      ? of(fallback)
      : throwError(() => error);
}
