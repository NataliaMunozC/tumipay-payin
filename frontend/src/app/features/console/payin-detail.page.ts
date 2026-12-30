import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AddressDisplay } from '../../shared/ui/address-display';
import { AmountDisplay } from '../../shared/ui/amount-display';
import { ConfirmationProgress } from '../../shared/ui/confirmation-progress';
import { StatusBadge } from '../../shared/ui/status-badge';
import { HOLD_REASON_LABELS } from '../../shared/ui/status-presentation';
import { keepFocus } from './keep-focus';
import { LoadStatus } from './load-status';
import { PayinDetailStore } from './payin-detail.store';

/** Everything about one order, without any data of its payer. */
@Component({
  selector: 'app-payin-detail-page',
  imports: [AddressDisplay, AmountDisplay, ConfirmationProgress, DatePipe, LoadStatus, StatusBadge],
  providers: [PayinDetailStore],
  template: `
    <div class="mx-auto grid max-w-3xl grid-cols-1 gap-6 p-6">
      <h1 class="text-2xl font-semibold text-brand-900">Detalle de la orden</h1>
      <!-- It exists from the start: screen readers only announce what changes in it. -->
      <div aria-live="polite" aria-atomic="true">
        @if (order(); as order) {
          <app-status-badge [status]="order.status" />
        }
      </div>

      <app-load-status [state]="store.state()" (retry)="store.retry()" />
      @if (store.notFound()) {
        <p>No encontramos esta orden.</p>
      }
      @if (order(); as order) {
        <section
          class="grid grid-cols-1 gap-4 rounded-card border border-brand-200 bg-white p-4"
          aria-labelledby="summary-heading"
        >
          <h2 id="summary-heading" class="text-xl font-semibold text-brand-900">Resumen</h2>
          <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            @if (order.hold_reason; as reason) {
              <div class="sm:col-span-2">
                <dt class="text-sm text-muted">Motivo</dt>
                <dd class="font-medium">{{ holdReasons[reason] }}</dd>
              </div>
            }
            <div>
              <dt class="text-sm text-muted">Monto</dt>
              <dd>
                <app-amount-display
                  [amount]="order.units"
                  [decimals]="order.decimals"
                  [asset]="order.asset"
                />
              </dd>
            </div>
            <div>
              <dt class="text-sm text-muted">Red</dt>
              <dd class="font-medium wrap-anywhere">{{ order.network }}</dd>
            </div>
            <div>
              <dt class="text-sm text-muted">Confirmaciones</dt>
              <dd class="font-medium">
                <app-confirmation-progress
                  compact
                  [current]="order.confirmations"
                  [required]="order.required_confirmations"
                />
              </dd>
            </div>
            <div>
              <dt class="text-sm text-muted">Creada</dt>
              <dd class="font-medium">
                <time [attr.datetime]="order.created_at">{{
                  order.created_at | date: 'dd/MM/yyyy HH:mm'
                }}</time>
              </dd>
            </div>
            <div>
              <dt class="text-sm text-muted">Vence</dt>
              <dd class="font-medium">
                @if (order.expires_at; as expiresAt) {
                  <time [attr.datetime]="expiresAt">{{
                    expiresAt | date: 'dd/MM/yyyy HH:mm'
                  }}</time>
                } @else {
                  {{ unassigned }}
                }
              </dd>
            </div>
            @if (!order.deposit_address) {
              <div>
                <dt class="text-sm text-muted">Dirección de depósito</dt>
                <dd class="font-medium">{{ unassigned }}</dd>
              </div>
            }
          </dl>
          @if (order.deposit_address; as address) {
            <app-address-display label="Dirección de depósito" [value]="address" />
          }
          <app-address-display navigable label="Enlace de pago" [value]="order.payment_url" />
        </section>

        <section
          class="grid grid-cols-1 gap-4 rounded-card border border-brand-200 bg-white p-4"
          aria-labelledby="support-heading"
        >
          <h2 id="support-heading" class="text-xl font-semibold text-brand-900">
            Datos para soporte
          </h2>
          <app-address-display label="Referencia" [value]="order.reference" />
          <app-address-display label="ID del pay-in" [value]="order.payin_id" />
          <app-address-display label="Identificador de la orden" [value]="order.client_order_id" />
        </section>

        <section
          class="grid grid-cols-1 gap-4 rounded-card border border-brand-200 bg-white p-4"
          aria-labelledby="history-heading"
        >
          <h2 id="history-heading" class="text-xl font-semibold text-brand-900">Historial</h2>
          <!-- Past states: nothing is in progress, so their icons do not spin. -->
          <ol class="grid grid-cols-1 gap-3 [&_svg]:animate-none">
            <!-- An order can return to a state, so the state does not identify the entry. -->
            @for (change of order.history; track $index) {
              <li class="flex flex-wrap items-center gap-x-4 gap-y-1">
                <app-status-badge [status]="change.status" />
                <time class="text-sm" [attr.datetime]="change.changed_at">{{
                  change.changed_at | date: 'dd/MM/yyyy HH:mm:ss'
                }}</time>
              </li>
            }
          </ol>
        </section>

        <section
          class="grid grid-cols-1 gap-4 rounded-card border border-brand-200 bg-white p-4"
          aria-labelledby="transactions-heading"
        >
          <h2 id="transactions-heading" class="text-xl font-semibold text-brand-900">
            Transacciones
          </h2>
          @if (order.transactions.length > 0) {
            <ul class="grid grid-cols-1 gap-4 divide-y divide-brand-200">
              @for (transaction of order.transactions; track transaction.tx_hash) {
                <li class="grid grid-cols-1 gap-4 not-last:pb-4">
                  @if (transaction.reverted) {
                    <p
                      class="justify-self-start rounded-button bg-status-warning-soft px-3 py-1 text-sm font-medium text-status-warning"
                    >
                      Revertida por la red
                    </p>
                  }
                  <app-address-display
                    label="Hash de la transacción"
                    [value]="transaction.tx_hash"
                    [explorerUrl]="transaction.explorer_url"
                  />
                  <app-address-display
                    label="Dirección de origen"
                    [value]="transaction.from_address"
                  />
                  <dl class="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <dt class="text-sm text-muted">Monto recibido</dt>
                      <dd>
                        <app-amount-display
                          [amount]="transaction.units"
                          [decimals]="order.decimals"
                          [asset]="order.asset"
                        />
                      </dd>
                    </div>
                    <div>
                      <dt class="text-sm text-muted">Bloque</dt>
                      <dd class="font-medium">{{ transaction.block }}</dd>
                    </div>
                    <div>
                      <dt class="text-sm text-muted">Confirmaciones</dt>
                      <dd class="font-medium">
                        <app-confirmation-progress
                          compact
                          [current]="transaction.confirmations"
                          [required]="order.required_confirmations"
                        />
                      </dd>
                    </div>
                  </dl>
                </li>
              }
            </ul>
          } @else {
            <p>Aún no hay transacciones.</p>
          }
        </section>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayinDetailPage {
  protected readonly store = inject(PayinDetailStore);

  protected readonly holdReasons = HOLD_REASON_LABELS;
  protected readonly unassigned = 'Aún sin asignar';
  protected readonly order = computed(() => {
    const detail = this.store.detail();
    return (
      detail && {
        ...detail,
        units: BigInt(detail.amount),
        transactions: detail.transactions.map((transaction) => ({
          ...transaction,
          units: BigInt(transaction.amount),
        })),
      }
    );
  });

  constructor() {
    keepFocus(this.store.state);
    // The router reuses the page when only the id changes.
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((params) => this.store.watch(params.get('id') ?? ''));
  }
}
