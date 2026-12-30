import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, Observable, Subject, switchMap } from 'rxjs';
import { ApiError } from '../../core/api-error';
import { PayinDetail } from '../../data-access/api/models/payin-detail';
import { PayinsService } from '../../data-access/api/services/payins.service';

/** Asks for the detail of one order. Provided by the page, so it is destroyed with it. */
@Injectable()
export class PayinDetailStore {
  private readonly api = inject(PayinsService);
  private readonly id$ = new Subject<string>();
  private readonly currentDetail = signal<PayinDetail | null>(null);
  private readonly isNotFound = signal(false);

  /** What the BFF reported, or `null` before the response. */
  readonly detail = this.currentDetail.asReadonly();
  /** Whether the merchant has no order with that id. */
  readonly notFound = this.isNotFound.asReadonly();

  constructor() {
    this.id$
      .pipe(
        // Another order cancels the request of the previous one, so its response cannot arrive late.
        switchMap((id) => this.load(id)),
        takeUntilDestroyed(),
      )
      .subscribe((detail) => this.currentDetail.set(detail));
  }

  watch(id: string): void {
    this.currentDetail.set(null);
    this.isNotFound.set(false);
    this.id$.next(id);
  }

  private load(id: string): Observable<PayinDetail> {
    return this.api.getPayin({ payin_id: id }).pipe(
      // On the request itself: after an error, another order can still be opened.
      catchError((error: ApiError) => {
        this.isNotFound.set(error.code === 'PAYIN_NOT_FOUND');
        return EMPTY;
      }),
    );
  }
}
