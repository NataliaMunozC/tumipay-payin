import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, EMPTY, map, merge, Observable, Subject, throwError } from 'rxjs';
import { ApiError } from '../../core/api-error';
import { CatalogService } from '../../core/catalog.service';
import { PayinPage } from '../../data-access/api/models/payin-page';
import { PayinsService } from '../../data-access/api/services/payins.service';
import { keepFocus } from './keep-focus';
import { loadable, LOADING } from './loadable';
import { PayinFiltersForm } from './payin-filters';
import {
  hasFilters,
  hasInvalidRange,
  isPositioned,
  isUnknownPosition,
  parsePayinQuery,
  PayinFilters,
  PayinQuery,
  toApiQuery,
  toUrlParams,
} from './payin-query';
import { PayinsResult } from './payins-result';

/** The orders of the merchant. The URL is its state: the filters navigate, and the page reads it. */
@Component({
  selector: 'app-payins-page',
  imports: [PayinFiltersForm, PayinsResult],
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
      <app-payins-result
        [state]="state()"
        [empty]="empty()"
        [positioned]="positioned()"
        (retry)="refresh$.next()"
      />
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
  /** Whether the asset or the network of the URL still have to be checked. */
  private readonly unchecked = computed(() => {
    const { asset, network } = this.query().filters;
    return (asset !== '' || network !== '') && this.catalogState().kind === 'loading';
  });
  private readonly invalid = computed(() => hasInvalidRange(this.query().filters));
  /** What to ask for, or `null` while it cannot be known or the range is invalid. */
  private readonly request = computed(() =>
    this.unchecked() || this.invalid() ? null : this.query(),
  );

  protected readonly refresh$ = new Subject<void>();
  private readonly result = loadable(
    merge(toObservable(this.request), this.refresh$.pipe(map(() => this.request()))),
    (query) => this.load(query),
  );
  /** For the merchant, waiting for the catalog is waiting for the orders. */
  protected readonly state = computed(() =>
    this.unchecked() && !this.invalid() ? LOADING : this.result(),
  );
  protected readonly positioned = computed(() => isPositioned(this.query()));
  protected readonly empty = computed(() =>
    hasFilters(this.query().filters)
      ? 'Ninguna orden coincide con los filtros.'
      : 'Aún no tienes órdenes de cobro.',
  );

  constructor() {
    keepFocus(this.state);
  }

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
          // Not an error for the merchant: it keeps loading until the first page arrives.
          return EMPTY;
        }
        return throwError(() => error);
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
