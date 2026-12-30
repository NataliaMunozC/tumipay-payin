import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, EMPTY, map, merge, Observable, of, Subject, switchMap } from 'rxjs';
import { ApiError } from '../../core/api-error';
import { CatalogService } from '../../core/catalog.service';
import { PayinPage } from '../../data-access/api/models/payin-page';
import { PayinsService } from '../../data-access/api/services/payins.service';
import { PayinFiltersForm } from './payin-filters';
import {
  hasInvalidRange,
  parsePayinQuery,
  PayinFilters,
  PayinQuery,
  toApiQuery,
  toUrlParams,
} from './payin-query';
import { PayinsTable } from './payins-table';

/** The orders of the merchant. The URL is its state: the filters navigate, and the page reads it. */
@Component({
  selector: 'app-payins-page',
  imports: [PayinFiltersForm, PayinsTable],
  providers: [CatalogService],
  template: `
    <div class="mx-auto grid max-w-7xl grid-cols-1 gap-6 p-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <h1 class="text-2xl font-semibold text-brand-900">Órdenes</h1>
        <button type="button" class="btn-primary" (click)="refresh$.next()">Actualizar</button>
      </div>
      <app-payin-filters
        [filters]="query().filters"
        [catalog]="catalog() ?? []"
        (applied)="apply($event)"
      />
      @if (page(); as current) {
        <app-payins-table [page]="current" />
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayinsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(PayinsService);
  private readonly catalogState = inject(CatalogService).state;

  private readonly url = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  /** `null` until it loads, and also if it fails. */
  protected readonly catalog = computed(() => {
    const state = this.catalogState();
    return state.kind === 'ready' ? state.assets : null;
  });
  protected readonly query = computed(() => parsePayinQuery(this.url(), this.catalog()), {
    // The catalog can arrive without changing the query, which must not be sent again.
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  /** What to ask for, or `null` while it cannot be known or the range is invalid. */
  private readonly request = computed(() => {
    const query = this.query();
    const { asset, network } = query.filters;
    const unchecked = (asset || network) && this.catalogState().kind === 'loading';
    return unchecked || hasInvalidRange(query.filters) ? null : query;
  });

  protected readonly refresh$ = new Subject<void>();
  protected readonly page = toSignal(
    merge(toObservable(this.request), this.refresh$.pipe(map(() => this.request()))).pipe(
      // A new query cancels the previous one, so a late response never replaces a newer one.
      switchMap((query) => (query ? this.load(query) : of(null))),
    ),
    { initialValue: null },
  );

  protected apply(filters: PayinFilters): void {
    // Without `after` or `before`: other filters start at the first page.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: toUrlParams(filters),
    });
  }

  private load(query: PayinQuery): Observable<PayinPage> {
    return this.api.listPayins(toApiQuery(query)).pipe(
      catchError((error: ApiError) => {
        if (isUnknownPosition(error)) {
          this.goToFirstPage(query.filters);
        }
        return EMPTY;
      }),
    );
  }

  /** Replaces the page that does not exist, so that the back button does not return to it. */
  private goToFirstPage(filters: PayinFilters): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: toUrlParams(filters),
      replaceUrl: true,
    });
  }
}

function isUnknownPosition({ fieldErrors }: ApiError): boolean {
  return fieldErrors.some(({ field }) => field === 'after' || field === 'before');
}
