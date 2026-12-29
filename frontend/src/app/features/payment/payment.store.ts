import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  exhaustMap,
  map,
  Observable,
  of,
  Subject,
  switchMap,
  takeWhile,
  tap,
  timer,
} from 'rxjs';
import { ApiError } from '../../core/api-error';
import { PayinStatus } from '../../data-access/api/models/payin-status';
import { PaymentView } from '../../data-access/api/models/payment-view';
import { PaymentService } from '../../data-access/api/services/payment.service';

const POLLING_MS = 3000;
/** The states after which the page stops asking. */
const FINAL: readonly PayinStatus[] = ['SETTLED', 'FAILED'];

type PollResult = { view: PaymentView } | { error: ApiError };

/** Follows one order by polling. Provided by the page, so it is destroyed with it. */
@Injectable()
export class PaymentStore {
  private readonly api = inject(PaymentService);
  private readonly token$ = new Subject<string>();
  private readonly currentView = signal<PaymentView | null>(null);
  private readonly isStale = signal(false);
  private readonly isNotFound = signal(false);

  /** The latest version that the BFF reported, or `null` before the first response. */
  readonly view = this.currentView.asReadonly();
  /** Whether the last request failed, so the view may be outdated. */
  readonly stale = this.isStale.asReadonly();
  /** Whether the link belongs to no order. */
  readonly notFound = this.isNotFound.asReadonly();

  constructor() {
    this.token$
      .pipe(
        switchMap((token) => this.poll(token)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  watch(token: string): void {
    // Versions belong to one order: those of another link cannot be compared.
    this.currentView.set(null);
    this.isStale.set(false);
    this.isNotFound.set(false);
    this.token$.next(token);
  }

  private poll(token: string): Observable<PollResult> {
    return timer(0, POLLING_MS).pipe(
      // Skips a poll while the previous request is pending, so responses never overlap.
      exhaustMap(() => this.request(token)),
      tap((result) => this.apply(result)),
      takeWhile(() => !this.finished()),
    );
  }

  private request(token: string): Observable<PollResult> {
    return this.api.getPayment({ token }).pipe(
      map((view): PollResult => ({ view })),
      // On the request itself: an error becomes a value and the polling goes on.
      catchError((error: ApiError) => of<PollResult>({ error })),
    );
  }

  private apply(result: PollResult): void {
    if ('error' in result) {
      const notFound = result.error.code === 'PAYIN_NOT_FOUND';
      this.isNotFound.set(notFound);
      this.isStale.set(!notFound);
      return;
    }
    this.isStale.set(false);
    const shown = this.currentView();
    if (!shown || result.view.version > shown.version) {
      this.currentView.set(result.view);
    }
  }

  private finished(): boolean {
    const status = this.currentView()?.status;
    return this.isNotFound() || (status !== undefined && FINAL.includes(status));
  }
}
