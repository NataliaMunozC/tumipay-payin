import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { errorMessage } from '../../core/error-messages';
import { AddressDisplay } from '../../shared/ui/address-display';
import { AmountDisplay } from '../../shared/ui/amount-display';
import { StatusBadge } from '../../shared/ui/status-badge';
import { STATUS_PRESENTATION } from '../../shared/ui/status-presentation';
import { PaymentStore } from './payment.store';

/** Public and read-only: shows the payer what the BFF reports about one order. */
@Component({
  selector: 'app-payment-page',
  imports: [AddressDisplay, AmountDisplay, NgTemplateOutlet, StatusBadge],
  providers: [PaymentStore],
  template: `
    <ng-template #notice>
      <p class="rounded-card border border-brand-600 bg-brand-100 p-4 font-medium">
        Entorno de prueba: la transacción es simulada. No envíes fondos reales.
      </p>
    </ng-template>

    <div class="mx-auto grid max-w-md grid-cols-1 gap-6 p-4">
      <h1 class="text-2xl font-semibold text-brand-900">Pago en stablecoins</h1>

      @if (store.notFound()) {
        <ng-container [ngTemplateOutlet]="notice" />
        <p>{{ notFoundMessage }}</p>
      } @else if (store.view(); as payment) {
        <div class="grid justify-items-start gap-2">
          <app-status-badge [status]="payment.status" />
          <p>{{ message() }}</p>
        </div>

        @if (payment.status === 'AWAITING_PAYMENT') {
          <section
            class="grid grid-cols-1 gap-6 rounded-card border border-brand-200 bg-white p-4"
            aria-labelledby="instructions-heading"
          >
            <h2 id="instructions-heading" class="text-xl font-semibold text-brand-900">
              Datos para el pago
            </h2>
            <dl class="grid grid-cols-1 gap-4">
              <div>
                <dt class="text-sm text-muted">Monto exacto</dt>
                <dd>
                  <app-amount-display
                    copyable
                    [amount]="amount()"
                    [decimals]="payment.decimals"
                    [asset]="payment.asset"
                  />
                </dd>
              </div>
              <div>
                <dt class="text-sm text-muted">Red</dt>
                <dd class="font-medium wrap-anywhere">{{ payment.network }}</dd>
              </div>
            </dl>
            <p class="font-medium wrap-anywhere">
              Envía solo {{ payment.asset }} por la red {{ payment.network }}. Si usas otra red u otro
              activo, puedes perder los fondos.
            </p>
            <ng-container [ngTemplateOutlet]="notice" />
            @if (payment.deposit_address; as address) {
              <app-address-display label="Dirección de depósito" [value]="address" />
            }
          </section>
        } @else {
          <ng-container [ngTemplateOutlet]="notice" />
        }

        <p class="text-sm text-muted wrap-anywhere">Referencia: {{ payment.reference }}</p>
      } @else {
        <ng-container [ngTemplateOutlet]="notice" />
        <p>Cargando la orden…</p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentPage {
  protected readonly store = inject(PaymentStore);

  protected readonly notFoundMessage = errorMessage('PAYIN_NOT_FOUND');
  protected readonly message = computed(() => {
    const view = this.store.view();
    return view ? STATUS_PRESENTATION[view.status].message : '';
  });
  protected readonly amount = computed(() => BigInt(this.store.view()?.amount ?? '0'));

  constructor() {
    // The URL carries the link token, so no request or link of this page may send it as referrer.
    const meta = inject(Meta);
    const tag = meta.addTag({ name: 'referrer', content: 'no-referrer' });
    inject(DestroyRef).onDestroy(() => {
      if (tag) {
        meta.removeTagElement(tag);
      }
    });

    // The router reuses the page when only the token changes.
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((params) => this.store.watch(params.get('token') ?? ''));
  }
}
