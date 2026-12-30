import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Shows the network confirmations that the backend reports. It is not a live region: a new
 * confirmation is not a change of state, so it is not announced.
 */
@Component({
  selector: 'app-confirmation-progress',
  template: `
    @if (compact()) {
      {{ current() }} de {{ required() }}
    } @else if (required() === 1) {
      <p>
        @if (current() === 0) {
          Esta red solo necesita una confirmación. La estamos esperando.
        } @else {
          La red ya confirmó la transferencia.
        }
      </p>
    } @else {
      <label class="grid grid-cols-1 gap-2">
        <span class="flex flex-wrap justify-between gap-x-4">
          <span class="text-sm text-muted">Confirmaciones de la red</span>&ngsp;
          <span class="font-medium">{{ current() }} de {{ required() }}</span>
        </span>
        <progress
          class="w-full accent-status-progress"
          [value]="current()"
          [max]="required()"
        ></progress>
      </label>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmationProgress {
  readonly current = input.required<number>();
  /** Confirmations that the network requires, as the backend reports them. */
  readonly required = input.required<number>();
  /** Only the count, for a table whose header already names it. */
  readonly compact = input(false, { transform: booleanAttribute });
}
