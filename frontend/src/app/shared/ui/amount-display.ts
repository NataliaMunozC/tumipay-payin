import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { DEFAULT_LOCALE, formatMinorUnits, toPlainAmount } from '../money/format-minor-units';
import { CopyButton } from './copy-button';

/** Shows an exact amount with its asset, and optionally copies it in plain form. */
@Component({
  selector: 'app-amount-display',
  imports: [CopyButton],
  template: `
    <span class="font-medium wrap-anywhere">{{ formatted() }} {{ asset() }}</span>
    @if (copyable()) {
      <app-copy-button label="Monto" [value]="plain()" />
    }
  `,
  host: { class: 'inline-flex flex-wrap items-center gap-x-4 gap-y-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AmountDisplay {
  /** Minor units. */
  readonly amount = input.required<bigint>();
  /** Decimals of the asset on its network, as the backend reports them. */
  readonly decimals = input.required<number>();
  readonly asset = input.required<string>();
  readonly locale = input(DEFAULT_LOCALE);
  readonly copyable = input(false, { transform: booleanAttribute });

  protected readonly formatted = computed(() =>
    formatMinorUnits(this.amount(), this.decimals(), this.locale()),
  );
  protected readonly plain = computed(() => toPlainAmount(this.amount(), this.decimals()));
}
