import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { map, startWith, Subject } from 'rxjs';
import { BalancesService } from '../../data-access/api/services/balances.service';
import { AmountDisplay } from '../../shared/ui/amount-display';
import { keepFocus } from './keep-focus';
import { LoadStatus } from './load-status';
import { loadable } from './loadable';

/** The balance of each asset, as the BFF reports it: nothing is calculated here. */
@Component({
  selector: 'app-balances-page',
  imports: [AmountDisplay, LoadStatus],
  template: `
    <div class="mx-auto grid max-w-7xl grid-cols-1 gap-6 p-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <h1 class="text-2xl font-semibold text-brand-900">Saldos</h1>
        <button type="button" class="btn-primary" (click)="refresh$.next()">Actualizar</button>
      </div>
      <app-load-status
        [state]="state()"
        [updatedAt]="state().data?.server_time ?? null"
        (retry)="refresh$.next()"
      />
      @if (state().data?.balances; as balances) {
        <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          @for (balance of balances; track balance.asset) {
            <div class="rounded-card border border-brand-200 bg-white p-4">
              <dt class="text-sm text-muted">{{ balance.asset }}</dt>
              <dd class="text-xl">
                <app-amount-display
                  [amount]="balance.units"
                  [decimals]="balance.decimals"
                  [asset]="balance.asset"
                />
              </dd>
            </div>
          }
        </dl>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BalancesPage {
  private readonly api = inject(BalancesService);

  protected readonly refresh$ = new Subject<void>();
  protected readonly state = loadable(this.refresh$.pipe(startWith(undefined)), () =>
    this.api.listBalances().pipe(
      map(({ balances, server_time }) => ({
        server_time,
        balances: balances.map((balance) => ({ ...balance, units: BigInt(balance.amount) })),
      })),
    ),
  );

  constructor() {
    keepFocus(this.state);
  }
}
