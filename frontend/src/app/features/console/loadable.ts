import { Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, Observable, of, scan, startWith, switchMap } from 'rxjs';

/** What a view knows about its data. With data and `failed`, the data may be outdated. */
export interface Loadable<T> {
  /** The last response, which stays while the next one is pending. */
  readonly data: T | null;
  readonly loading: boolean;
  /** Whether the last request that ended failed. It stays until the next success. */
  readonly failed: boolean;
}

export const LOADING: Loadable<never> = { data: null, loading: true, failed: false };
export const IDLE: Loadable<never> = { data: null, loading: false, failed: false };

/** `source` is the query that the data answer, as text. */
type State<T> = Loadable<T> & { readonly source?: string };

/**
 * Turns the requests of a view into one signal. The same query again is an update, whose failure
 * keeps the data. The failure of another query removes them, because they are not its result.
 * Without a query (`null`) there is nothing to show.
 */
export function loadable<Q, T>(
  queries$: Observable<Q | null>,
  load: (query: Q) => Observable<T>,
): Signal<Loadable<T>> {
  return toSignal(
    queries$.pipe(
      // A new query cancels the previous one, so a late response never replaces a newer one.
      switchMap((query) => (query === null ? of(() => IDLE) : request(query, load))),
      scan((state: State<T>, next) => next(state), LOADING),
    ),
    { initialValue: LOADING },
  );
}

/** Each step of one request, as the change that it makes to the state. */
function request<Q, T>(
  query: Q,
  load: (query: Q) => Observable<T>,
): Observable<(state: State<T>) => State<T>> {
  const source = JSON.stringify(query);
  return load(query).pipe(
    map((data) => (): State<T> => ({ data, source, loading: false, failed: false })),
    // On the request itself: after an error, the next query still works.
    catchError(() =>
      of(
        (state: State<T>): State<T> => ({
          data: state.source === source ? state.data : null,
          source,
          loading: false,
          failed: true,
        }),
      ),
    ),
    startWith((state: State<T>): State<T> => ({ ...state, loading: true })),
  );
}
