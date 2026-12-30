import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { errorMessage } from '../../core/error-messages';
import { PayinStatus } from '../../data-access/api/models/payin-status';
import { AddressDisplay } from '../../shared/ui/address-display';
import { AmountDisplay } from '../../shared/ui/amount-display';
import { ConfirmationProgress } from '../../shared/ui/confirmation-progress';
import { ExpirationCountdown } from '../../shared/ui/expiration-countdown';
import { PaymentQr } from '../../shared/ui/payment-qr';
import { StatusBadge } from '../../shared/ui/status-badge';
import {
  HOLD_MESSAGES,
  REORG_MESSAGE,
  STATUS_PRESENTATION,
} from '../../shared/ui/status-presentation';
import { PaymentStore } from './payment.store';

/** States in which the payer may have to give the reference to support, so it can be copied. */
const SUPPORT_STATUSES: readonly PayinStatus[] = ['EXPIRED', 'ON_HOLD', 'FAILED'];

/** Public and read-only: shows the payer what the BFF reports about one order. */
@Component({
  selector: 'app-payment-page',
  imports: [
    AddressDisplay,
    AmountDisplay,
    ConfirmationProgress,
    ExpirationCountdown,
    NgTemplateOutlet,
    PaymentQr,
    StatusBadge,
  ],
  providers: [PaymentStore],
  template: `
    <ng-template #notice>
      <p class="rounded-card border border-brand-600 bg-brand-100 p-4 font-medium">
        Entorno de prueba: la transacción es simulada. No envíes fondos reales.
      </p>
    </ng-template>

    <div class="mx-auto grid max-w-md grid-cols-1 gap-6 p-4">
      <div>
        <h1 class="text-2xl font-semibold text-brand-900">Pago en stablecoins</h1>
        <!-- Both regions exist from the start: screen readers only announce what changes in them. -->
        <div role="status">
          @if (store.stale()) {
            <p
              class="mt-4 rounded-card bg-status-warning-soft p-4 font-medium text-status-warning"
            >
              No pudimos actualizar el estado. Puede estar desactualizado; seguimos intentando.
            </p>
          }
        </div>
        <div aria-live="polite" aria-atomic="true">
          @if (store.view(); as payment) {
            <div class="mt-6 grid justify-items-start gap-2">
              <app-status-badge [status]="payment.status" />
              <p>{{ message() }}</p>
            </div>
          }
        </div>
      </div>

      @if (store.notFound()) {
        <ng-container [ngTemplateOutlet]="notice" />
        <p>{{ notFoundMessage }}</p>
      } @else if (store.view(); as payment) {
        @if (payment.status === 'AWAITING_PAYMENT' && !payment.reorg_detected) {
          <section
            class="grid grid-cols-1 gap-6 rounded-card border border-brand-200 bg-white p-4"
            aria-labelledby="instructions-heading"
          >
            <h2 id="instructions-heading" class="text-xl font-semibold text-brand-900">
              Datos para el pago
            </h2>
            @if (payment.expires_at; as expiresAt) {
              @if (store.serverClock(); as clock) {
                <app-expiration-countdown
                  [expiresAt]="expiresAt"
                  [clock]="clock"
                  (reachedZero)="store.refresh()"
                />
              }
            }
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
            @if (payment.payment_uri; as uri) {
              <div class="grid justify-items-center gap-2">
                <p>También puedes escanear este código con tu wallet.</p>
                @defer {
                  <app-payment-qr [uri]="uri" />
                } @placeholder {
                  <div class="aspect-square w-full max-w-64"></div>
                } @error {
                  <p>No pudimos cargar el código QR. Usa el monto y la dirección.</p>
                }
              </div>
            }
          </section>
        } @else {
          <ng-container [ngTemplateOutlet]="notice" />
        }

        @if (payment.status === 'DETECTED') {
          <app-confirmation-progress
            [current]="payment.confirmations"
            [required]="payment.required_confirmations"
          />
        }

        <ng-template #transaction>
          @if (payment.tx_hash; as hash) {
            <app-address-display
              label="Hash de la transacción"
              [value]="hash"
              [explorerUrl]="payment.explorer_url"
            />
          }
        </ng-template>

        @if (payment.status === 'SETTLED') {
          <section
            class="grid grid-cols-1 gap-4 rounded-card border border-brand-200 bg-white p-4"
            aria-labelledby="summary-heading"
          >
            <h2 id="summary-heading" class="text-xl font-semibold text-brand-900">
              Resumen del pago
            </h2>
            <dl class="grid grid-cols-1 gap-4">
              <div>
                <dt class="text-sm text-muted">Monto</dt>
                <dd>
                  <app-amount-display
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
              <div>
                <dt class="text-sm text-muted">Referencia</dt>
                <dd class="font-medium wrap-anywhere">{{ payment.reference }}</dd>
              </div>
            </dl>
            <ng-container [ngTemplateOutlet]="transaction" />
          </section>
        } @else {
          <ng-container [ngTemplateOutlet]="transaction" />
          @if (needsSupport()) {
            <app-address-display label="Referencia" [value]="payment.reference" />
          } @else {
            <p class="text-sm text-muted wrap-anywhere">Referencia: {{ payment.reference }}</p>
          }
        }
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
    if (!view) {
      return '';
    }
    if (view.reorg_detected) {
      return REORG_MESSAGE;
    }
    return view.hold_reason
      ? HOLD_MESSAGES[view.hold_reason]
      : STATUS_PRESENTATION[view.status].message;
  });
  protected readonly needsSupport = computed(() => {
    const view = this.store.view();
    return !!view && (view.reorg_detected || SUPPORT_STATUSES.includes(view.status));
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
