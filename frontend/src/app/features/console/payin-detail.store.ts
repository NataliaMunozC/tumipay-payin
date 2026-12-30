import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  concat,
  defer,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  interval,
  map,
  Observable,
  of,
  scan,
  startWith,
  Subject,
  switchMap,
  takeUntil,
  takeWhile,
  tap,
  timeout,
} from 'rxjs';
import { ApiError } from '../../core/api-error';
import { PayinDetail } from '../../data-access/api/models/payin-detail';
import { PayinsService } from '../../data-access/api/services/payins.service';
import { PayinChannel, PayinChannelEvent } from '../../data-access/realtime/payin-channel';
import { Loadable } from './loadable';

const POLLING_MS = 3000;
const REQUEST_TIMEOUT_MS = 10_000;

type PollResult = { detail: PayinDetail } | { failure: unknown };

/** What the channel has said so far: whether it is lost, and the highest version. */
interface ChannelState {
  down: boolean;
  version: number;
}

/**
 * Follows one order. The channel only tells its version, and the detail always comes from a request.
 * While the channel is down it polls. Provided by the page, so it is destroyed with it.
 */
@Injectable()
export class PayinDetailStore {
  private readonly api = inject(PayinsService);
  private readonly channel = inject(PayinChannel);
  private readonly id$ = new Subject<string>();
  private readonly retry$ = new Subject<void>();
  /** The merchant has no such order, so there is nothing to follow. */
  private readonly finished$ = new Subject<void>();
  private readonly currentDetail = signal<PayinDetail | null>(null);
  private readonly isNotFound = signal(false);
  private readonly isLoading = signal(false);
  private readonly hasFailed = signal(false);

  /** The latest version that the BFF reported, or `null` before the first response. */
  readonly detail = this.currentDetail.asReadonly();
  /** Whether the merchant has no order with that id. */
  readonly notFound = this.isNotFound.asReadonly();
  /** Only the first request and its retries are `loading`: the updates are not shown. */
  readonly state = computed<Loadable<PayinDetail>>(() => ({
    data: this.currentDetail(),
    loading: this.isLoading(),
    failed: this.hasFailed(),
  }));

  constructor() {
    this.id$
      .pipe(
        // Another order cancels everything of the previous one, so nothing of it can arrive late.
        switchMap((id) => this.follow(id).pipe(takeUntil(this.finished$))),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  watch(id: string): void {
    // Versions belong to one order: those of another cannot be compared.
    this.currentDetail.set(null);
    this.isNotFound.set(false);
    this.isLoading.set(true);
    this.hasFailed.set(false);
    this.id$.next(id);
  }

  /** Asks now for an order that could not be loaded, without waiting for the next poll. */
  retry(): void {
    this.isLoading.set(true);
    this.retry$.next();
  }

  private follow(id: string): Observable<unknown> {
    return concat(
      this.pollUntil(id, 0),
      defer(() => this.followChannel(id)),
    );
  }

  private followChannel(id: string): Observable<unknown> {
    return this.channel.watch(id).pipe(
      scan(nextState, { down: false, version: 0 }),
      // Repeated or late messages, and failed retries, must not restart the requests.
      distinctUntilChanged((a, b) => a.down === b.down && a.version === b.version),
      // A newer version cancels a pending request, whose response could be older.
      switchMap(({ down, version }) => {
        if (down) {
          return this.poll(id);
        }
        if (this.shows(version)) {
          // The channel has just confirmed that the detail is current.
          this.hasFailed.set(false);
          return EMPTY;
        }
        return this.pollUntil(id, version);
      }),
    );
  }

  /** Asks until the detail shown has at least that version. */
  private pollUntil(id: string, version: number): Observable<PollResult> {
    return this.poll(id).pipe(takeWhile(() => !this.shows(version)));
  }

  private poll(id: string): Observable<PollResult> {
    return this.retry$.pipe(
      startWith(null),
      switchMap(() => interval(POLLING_MS).pipe(startWith(null))),
      // Skips a poll while the previous request is pending, so responses never overlap.
      exhaustMap(() => this.request(id)),
      tap((result) => {
        this.isLoading.set(false);
        this.hasFailed.set('failure' in result);
        if ('detail' in result) {
          this.show(result.detail);
        } else {
          this.showFailure(result.failure);
        }
      }),
    );
  }

  private request(id: string): Observable<PollResult> {
    return this.api.getPayin({ payin_id: id }).pipe(
      timeout(REQUEST_TIMEOUT_MS),
      map((detail): PollResult => ({ detail })),
      // On the request itself: an error becomes a value and the polling goes on.
      catchError((failure: unknown) => of<PollResult>({ failure })),
    );
  }

  private shows(version: number): boolean {
    const shown = this.currentDetail();
    return shown !== null && shown.version >= version;
  }

  private show(detail: PayinDetail): void {
    if (!this.shows(detail.version)) {
      this.currentDetail.set(detail);
    }
  }

  private showFailure(failure: unknown): void {
    if (failure instanceof ApiError && failure.code === 'PAYIN_NOT_FOUND') {
      this.currentDetail.set(null);
      this.isNotFound.set(true);
      this.hasFailed.set(false);
      this.finished$.next();
    }
  }
}

function nextState({ version }: ChannelState, event: PayinChannelEvent): ChannelState {
  return event === 'down'
    ? { down: true, version }
    : { down: false, version: Math.max(version, event.version) };
}
