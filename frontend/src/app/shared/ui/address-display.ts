import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { CopyButton } from './copy-button';

const VISIBLE_START = 6;
const VISIBLE_END = 4;

/** Shows an address, a hash or a link, and copies its full value. */
@Component({
  selector: 'app-address-display',
  imports: [CopyButton],
  template: `
    <p class="text-sm text-muted">{{ label() }}</p>
    <p class="font-mono break-all">
      @if (shortValue(); as short) {
        <span aria-hidden="true">{{ short }}</span>
        <span class="sr-only">{{ value() }}</span>
      } @else {
        <span>{{ value() }}</span>
      }
    </p>
    <div class="mt-2 flex flex-wrap items-center gap-4">
      <app-copy-button [value]="value()" [label]="label()" />
      @if (explorerUrl(); as url) {
        <a
          class="text-sm font-medium text-brand-600 underline"
          target="_blank"
          rel="noopener noreferrer"
          [href]="url"
          >Ver en el explorador (abre otra pestaña)</a
        >
      }
    </div>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddressDisplay {
  readonly value = input.required<string>();
  readonly label = input.required<string>();
  readonly explorerUrl = input<string | null>();
  /** Shortens only what is seen. Never use it for the deposit address. */
  readonly truncate = input(false, { transform: booleanAttribute });

  /** The shortened text, or `null` when the full value is shown. */
  protected readonly shortValue = computed(() => {
    const value = this.value();
    return this.truncate() && value.length > VISIBLE_START + VISIBLE_END + 1
      ? `${value.slice(0, VISIBLE_START)}…${value.slice(-VISIBLE_END)}`
      : null;
  });
}
