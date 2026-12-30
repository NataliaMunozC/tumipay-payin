import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PayinStatus } from '../../data-access/api/models/payin-status';
import { STATUS_ICONS, STATUS_PRESENTATION } from './status-presentation';

/** Shows the state of an order with icon, text and color. */
@Component({
  selector: 'app-status-badge',
  template: `
    <span
      class="inline-flex items-center gap-2 rounded-button px-3 py-1 text-sm font-medium"
      [class]="presentation().colors"
      [attr.data-status]="status()"
    >
      <svg
        class="size-4 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        [class.animate-spin]="spins()"
        [class.motion-reduce:animate-none]="spins()"
        [attr.data-icon]="presentation().icon"
      >
        <path [attr.d]="drawing()" />
      </svg>
      <span>{{ presentation().label }}</span>
    </span>
  `,
  host: { class: 'inline-block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusBadge {
  readonly status = input.required<PayinStatus>();

  protected readonly presentation = computed(() => STATUS_PRESENTATION[this.status()]);
  protected readonly drawing = computed(() => STATUS_ICONS[this.presentation().icon]);
  protected readonly spins = computed(() => this.presentation().icon === 'spinner');
}
