import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  concat,
  defer,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  filter,
  map,
  merge,
  Observable,
  of,
  share,
  Subject,
  switchMap,
  takeUntil,
  takeWhile,
  tap,
  timeout,
  timer,
} from 'rxjs';
import { ApiError } from '../../core/api-error';
import { PaymentView } from '../../data-access/api/models/payment-view';
import { PaymentService } from '../../data-access/api/services/payment.service';
import { PaymentChannel } from '../../data-access/realtime/payment-channel';

const POLLING_MS = 3000;
const REQUEST_TIMEOUT_MS = 10_000;

type PollResult = { view: PaymentView } | { failure: unknown };

/** The time of the BFF, and when it was received according to `performance.now()`. */
export interface ServerClock {
  /** Milliseconds since the epoch. */
  serverTime: number;
  receivedAt: number;
}

/**
 * Follows one order through the real-time channel, and by polling while the channel is down.
 * Provided by the page, so it is destroyed with it.
 */
@Injectable()
export class PaymentStore {
  private readonly api = inject(PaymentService);
  private readonly channel = inject(PaymentChannel);
  private readonly token$ = new Subject<string>();
  private readonly refresh$ = new Subject<void>();
  /** The order will not change again, or does not exist. */
  private readonly finished$ = new Subject<void>();
  private readonly currentView = signal<PaymentView | null>(null);
  private readonly isStale = signal(false);
  private readonly isNotFound = signal(false);
  private readonly clock = signal<ServerClock | null>(null);

  /** The latest version that the BFF reported, or `null` before the first response. */
  readonly view = this.currentView.asReadonly();
  /** Whether the last request failed, so the view may be outdated. */
  readonly stale = this.isStale.asReadonly();
  /** Whether the link belongs to no order. */
  readonly notFound = this.isNotFound.asReadonly();
  /** Tells the time of the BFF without trusting the clock of the device. */
  readonly serverClock = this.clock.asReadonly();

  constructor() {
    this.token$
      .pipe(
        switchMap((token) => this.follow(token).pipe(takeUntil(this.finished$))),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  watch(token: string): void {
    // Versions belong to one order: those of another link cannot be compared.
    this.currentView.set(null);
    this.isStale.set(false);
    this.isNotFound.set(false);
    this.clock.set(null);
    this.token$.next(token);
  }

  /** Asks for the view now, without waiting for the channel. Polling already does it by itself. */
  refresh(): void {
    this.refresh$.next();
  }

  private follow(token: string): Observable<unknown> {
    return concat(
      this.pollUntilSuccess(token),
      defer(() => this.followChannel(token)),
    );
  }

  private followChannel(token: string): Observable<unknown> {
    let down = false;
    const events$ = this.channel.watch(token).pipe(
      tap((event) => {
        down = event === 'down';
        if (event !== 'down') {
          this.show(event.view);
        }
      }),
      share(),
    );
    const fallback$ = events$.pipe(
      map((event) => event === 'down'),
      // Each failed retry reports `down` again, which must not restart the polling.
      distinctUntilChanged(),
      switchMap((isDown) => (isDown ? this.poll(token) : EMPTY)),
    );
    const refreshes$ = this.refresh$.pipe(
      filter(() => !down),
      exhaustMap(() => this.pollUntilSuccess(token).pipe(takeUntil(events$))),
    );
    return merge(fallback$, refreshes$);
  }

  private pollUntilSuccess(token: string): Observable<PollResult> {
    return this.poll(token).pipe(takeWhile((result) => 'failure' in result));
  }

  private poll(token: string): Observable<PollResult> {
    return timer(0, POLLING_MS).pipe(
      // Skips a poll while the previous request is pending, so responses never overlap.
      exhaustMap(() => this.request(token)),
      tap((result) => {
        if ('view' in result) {
          this.show(result.view);
        } else {
          this.showFailure(result.failure);
        }
      }),
    );
  }

  private request(token: string): Observable<PollResult> {
    return this.api.getPayment({ token }).pipe(
      timeout(REQUEST_TIMEOUT_MS),
      map((view): PollResult => ({ view })),
      // On the request itself: an error becomes a value and the polling goes on.
      catchError((failure: unknown) => of<PollResult>({ failure })),
    );
  }

  /** Every view comes through here, from a request or from the channel. */
  private show(view: PaymentView): void {
    this.isStale.set(false);
    this.updateClock(view);
    const shown = this.currentView();
    if (!shown || view.version > shown.version) {
      this.currentView.set(view);
    }
    // SETTLED is not the end: a reorg can still change it.
    if (this.currentView()?.status === 'FAILED') {
      this.finished$.next();
    }
  }

  private showFailure(failure: unknown): void {
    const notFound = failure instanceof ApiError && failure.code === 'PAYIN_NOT_FOUND';
    this.isNotFound.set(notFound);
    this.isStale.set(!notFound);
    if (notFound) {
      this.finished$.next();
    }
  }

  /** The same version can bring a later time. A late message must not move it back. */
  private updateClock(view: PaymentView): void {
    const serverTime = Date.parse(view.server_time);
    const current = this.clock();
    if (!current || serverTime > current.serverTime) {
      this.clock.set({ serverTime, receivedAt: performance.now() });
    }
  }
}
