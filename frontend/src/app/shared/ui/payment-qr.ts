import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { encode } from 'uqr';

/** The empty margin that readers need, in modules. */
const QUIET_ZONE = 4;

/**
 * The payment URI as a QR code, always dark on white. It draws one path instead of inserting the SVG
 * text of the library, which would need `bypassSecurityTrust*`.
 */
@Component({
  selector: 'app-payment-qr',
  template: `
    <svg
      class="aspect-square w-full bg-white text-brand-950"
      role="img"
      aria-label="Código QR para pagar. Contiene la misma dirección y el mismo monto de esta página."
      shape-rendering="crispEdges"
      [attr.viewBox]="'0 0 ' + code().size + ' ' + code().size"
    >
      <path fill="currentColor" [attr.d]="path()" />
    </svg>
  `,
  host: { class: 'block w-full max-w-64' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentQr {
  /** As the backend builds it. */
  readonly uri = input.required<string>();

  protected readonly code = computed(() => encode(this.uri(), { border: QUIET_ZONE }));
  protected readonly path = computed(() => this.code().data.map(rowPath).join(''));
}

/** One rectangle per run of dark modules, so that no gap shows between neighbours. */
function rowPath(row: boolean[], y: number): string {
  let path = '';
  for (let x = 0; x < row.length; x++) {
    const start = x;
    while (row[x]) x++;
    const width = x - start;
    if (width > 0) {
      path += `M${start} ${y}h${width}v1h-${width}z`;
    }
  }
  return path;
}
