import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { PayinPage } from '../../data-access/api/models/payin-page';
import { LoadStatus } from './load-status';
import { Loadable } from './loadable';
import { PayinsTable } from './payins-table';

/** The result of asking for one page of orders, for the list and the tray. */
@Component({
  selector: 'app-payins-result',
  imports: [LoadStatus, PayinsTable, RouterLink],
  template: `
    <app-load-status
      [state]="state()"
      [empty]="emptyMessage()"
      [updatedAt]="state().data?.server_time ?? null"
      (retry)="retry.emit()"
    />
    @if (isEmpty()) {
      @if (positioned() && !state().loading) {
        <a
          class="justify-self-start font-medium text-brand-600 underline"
          queryParamsHandling="merge"
          [routerLink]="[]"
          [queryParams]="{ after: null, before: null }"
          >Volver a la primera página</a
        >
      }
    } @else if (state().data; as page) {
      <app-payins-table [withReason]="withReason()" [page]="page" />
    }
  `,
  host: { class: 'grid grid-cols-1 gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayinsResult {
  readonly state = input.required<Loadable<PayinPage>>();
  /** What to say when the first page has no orders. */
  readonly empty = input.required<string>();
  /** Whether the URL asks for a page by position, and not for the first one. */
  readonly positioned = input.required<boolean>();
  readonly withReason = input(false, { transform: booleanAttribute });
  readonly retry = output();

  protected readonly isEmpty = computed(() => this.state().data?.items.length === 0);
  protected readonly emptyMessage = computed(() => {
    if (!this.isEmpty()) {
      return null;
    }
    return this.positioned() ? 'No hay más órdenes en esta página.' : this.empty();
  });
}
