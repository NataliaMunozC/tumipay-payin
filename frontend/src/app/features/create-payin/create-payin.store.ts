import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, exhaustMap, map, Observable, of, startWith, Subject, tap } from 'rxjs';
import { ApiError } from '../../core/api-error';
import { CreatePayinRequest } from '../../data-access/api/models/create-payin-request';
import { PayinsService } from '../../data-access/api/services/payins.service';

export type CreatePayinState =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'created'; payinId: string; paymentUrl: string }
  | { kind: 'failed'; error: ApiError };

/** Creates orders, one request at a time. Provided by the page, so it is destroyed with it. */
@Injectable()
export class CreatePayinStore {
  private readonly api = inject(PayinsService);
  private readonly submit$ = new Subject<CreatePayinRequest>();
  private readonly current = signal<CreatePayinState>({ kind: 'idle' });

  /** The key of the order being attempted, with the data it belongs to. */
  private intent: { key: string; data: string } | null = null;

  readonly state = this.current.asReadonly();

  constructor() {
    this.submit$
      .pipe(
        // Ignores submissions while a request is in progress.
        exhaustMap((request) => this.create(request)),
        takeUntilDestroyed(),
      )
      .subscribe((state) => this.current.set(state));
  }

  submit(request: CreatePayinRequest): void {
    this.submit$.next(request);
  }

  /** Leaves the created order behind, to start another one. */
  reset(): void {
    this.current.set({ kind: 'idle' });
  }

  private create(request: CreatePayinRequest): Observable<CreatePayinState> {
    return this.api.createPayin({ 'Idempotency-Key': this.keyFor(request), body: request }).pipe(
      // The intent is fulfilled: the next submission is another order.
      tap(() => (this.intent = null)),
      map(
        ({ payin_id, payment_url }): CreatePayinState => ({
          kind: 'created',
          payinId: payin_id,
          paymentUrl: payment_url,
        }),
      ),
      // On the request itself: an error becomes a state and the merchant can submit again.
      catchError((error: ApiError) => of<CreatePayinState>({ kind: 'failed', error })),
      startWith<CreatePayinState>({ kind: 'submitting' }),
    );
  }

  /** Same data, same key: if the lost response had created the order, the BFF returns that one. */
  private keyFor(request: CreatePayinRequest): string {
    const data = JSON.stringify(request);
    if (this.intent?.data !== data) {
      this.intent = { key: crypto.randomUUID(), data };
    }
    return this.intent.key;
  }
}
