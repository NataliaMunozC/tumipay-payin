import { DatePipe } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { PayinPage } from '../../data-access/api/models/payin-page';
import { AmountDisplay } from '../../shared/ui/amount-display';
import { ConfirmationProgress } from '../../shared/ui/confirmation-progress';
import { StatusBadge } from '../../shared/ui/status-badge';
import { HOLD_REASON_LABELS } from '../../shared/ui/status-presentation';

/** One page of orders, with the links to the pages next to it. */
@Component({
  selector: 'app-payins-table',
  imports: [AmountDisplay, ConfirmationProgress, DatePipe, RouterLink, StatusBadge],
  template: `
    <!-- Focusable, so that the keyboard can scroll it on a narrow screen. -->
    <div
      role="region"
      tabindex="0"
      aria-label="Tabla de órdenes"
      class="overflow-x-auto rounded-card border border-brand-200 bg-white"
    >
      <table class="w-full text-left text-sm whitespace-nowrap">
        <thead class="border-b border-brand-200 text-muted">
          <tr>
            <th scope="col" class="p-3 font-medium">ID del pay-in</th>
            <th scope="col" class="p-3 font-medium">Identificador de la orden</th>
            <th scope="col" class="p-3 font-medium">Monto</th>
            <th scope="col" class="p-3 font-medium">Red</th>
            <th scope="col" class="p-3 font-medium">Estado</th>
            @if (withReason()) {
              <th scope="col" class="p-3 font-medium">Motivo</th>
            }
            <th scope="col" class="p-3 font-medium">Confirmaciones</th>
            <th scope="col" class="p-3 font-medium">Creada</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-brand-200">
          @for (order of orders(); track order.payin_id) {
            <tr>
              <td class="p-3 font-mono">
                <a class="text-brand-600 underline" [routerLink]="['/payins', order.payin_id]">{{
                  order.payin_id
                }}</a>
              </td>
              <td class="p-3">{{ order.client_order_id }}</td>
              <td class="p-3">
                <app-amount-display
                  [amount]="order.units"
                  [decimals]="order.decimals"
                  [asset]="order.asset"
                />
              </td>
              <td class="p-3">{{ order.network }}</td>
              <td class="p-3">
                <app-status-badge [status]="order.status" />
              </td>
              @if (withReason()) {
                <td class="p-3">{{ order.reason }}</td>
              }
              <td class="p-3">
                <app-confirmation-progress
                  compact
                  [current]="order.confirmations"
                  [required]="order.required_confirmations"
                />
              </td>
              <td class="p-3">
                <time [attr.datetime]="order.created_at">{{
                  order.created_at | date: 'dd/MM/yyyy HH:mm'
                }}</time>
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (page().previous_before || page().next_after) {
      <nav aria-label="Páginas" class="mt-4 flex justify-between gap-4">
        <span>
          @if (page().previous_before; as before) {
            <a
              class="font-medium text-brand-600 underline"
              queryParamsHandling="merge"
              [routerLink]="[]"
              [queryParams]="{ before, after: null }"
              >Anterior</a
            >
          }
        </span>
        @if (page().next_after; as after) {
          <a
            class="font-medium text-brand-600 underline"
            queryParamsHandling="merge"
            [routerLink]="[]"
            [queryParams]="{ after, before: null }"
            >Siguiente</a
          >
        }
      </nav>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayinsTable {
  readonly page = input.required<PayinPage>();
  /** Adds the reason of the review, for the orders that are `ON_HOLD`. */
  readonly withReason = input(false, { transform: booleanAttribute });

  protected readonly orders = computed(() =>
    this.page().items.map((order) => ({
      ...order,
      units: BigInt(order.amount),
      reason: order.hold_reason ? HOLD_REASON_LABELS[order.hold_reason] : '',
    })),
  );
}
