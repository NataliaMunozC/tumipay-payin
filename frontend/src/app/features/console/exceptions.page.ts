import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, EMPTY, map, merge, Observable, Subject, switchMap } from 'rxjs';
import { ApiError } from '../../core/api-error';
import { PayinPage } from '../../data-access/api/models/payin-page';
import { PayinsService } from '../../data-access/api/services/payins.service';
import {
  isUnknownPosition,
  NO_FILTERS,
  parsePayinQuery,
  PayinQuery,
  toApiQuery,
} from './payin-query';
import { PayinsTable } from './payins-table';

/** The orders under review, each with its reason. The URL only decides the page. */
@Component({
  selector: 'app-exceptions-page',
  imports: [PayinsTable],
  template: `
    <div class="mx-auto grid max-w-7xl grid-cols-1 gap-6 p-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <h1 class="text-2xl font-semibold text-brand-900">Órdenes en revisión</h1>
        <button type="button" class="btn-primary" (click)="refresh$.next()">Actualizar</button>
      </div>
      @if (page(); as current) {
        <app-payins-table withReason [page]="current" />
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExceptionsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(PayinsService);

  private readonly url = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly query = computed<PayinQuery>(() => ({
    ...parsePayinQuery(this.url(), null),
    // Any filter of the URL is ignored.
    filters: { ...NO_FILTERS, status: 'ON_HOLD' },
  }));

  protected readonly refresh$ = new Subject<void>();
  protected readonly page = toSignal(
    merge(toObservable(this.query), this.refresh$.pipe(map(() => this.query()))).pipe(
      // Another page cancels the previous one, so a late response never replaces a newer one.
      switchMap((query) => this.load(query)),
    ),
    { initialValue: null },
  );

  private load(query: PayinQuery): Observable<PayinPage> {
    return this.api.listPayins(toApiQuery(query)).pipe(
      catchError((error: ApiError) => {
        if (isUnknownPosition(error)) {
          // Replaces the page that does not exist, so that the back button does not return to it.
          void this.router.navigate([], { relativeTo: this.route, replaceUrl: true });
        }
        return EMPTY;
      }),
    );
  }
}
