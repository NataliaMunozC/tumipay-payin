import { render, screen } from '@testing-library/angular';
import { encode } from 'uqr';
import { expectNoAxeViolations } from '../../../testing/axe';
import { PaymentQr } from './payment-qr';
import * as stories from './payment-qr.stories';

const URI =
  'ethereum:0x00000000000000000000000000000000de300002@80002/transfer?address=0x1111222233334444555566667777888899990000&uint256=125500000';

describe('PaymentQr', () => {
  function setup(uri = URI) {
    return render(PaymentQr, { inputs: { uri } });
  }

  /** Reads the drawing back, one row of text per row of modules. */
  function drawn(): string[] {
    const svg = screen.getByRole('img');
    const size = Number(svg.getAttribute('viewBox')?.split(' ')[2]);
    const rows = Array.from({ length: size }, () => Array<string>(size).fill('.'));
    const path = svg.querySelector('path')?.getAttribute('d') ?? '';
    for (const [, x, y, width] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      rows[Number(y)]?.fill('#', Number(x), Number(x) + Number(width));
    }
    return rows.map((row) => row.join(''));
  }

  it('[F2 8.3] draws the code of the URI, with its quiet zone', async () => {
    await setup();

    const code = encode(URI, { border: 4 }).data;
    expect(drawn()).toEqual(code.map((row) => row.map((dark) => (dark ? '#' : '.')).join('')));

    // Without the library: the empty margin, and the corner that every QR code has.
    const rows = drawn();
    for (const row of rows.slice(0, 4)) expect(row).toMatch(/^\.+$/);
    expect(rows.slice(4, 11).map((row) => row.slice(0, 12))).toEqual([
      '....#######.',
      '....#.....#.',
      '....#.###.#.',
      '....#.###.#.',
      '....#.###.#.',
      '....#.....#.',
      '....#######.',
    ]);
  });

  it('[F2 8.3] follows the URI', async () => {
    const { fixture } = await setup();
    const before = drawn();

    fixture.componentRef.setInput('uri', URI.replace('125500000', '125500001'));
    fixture.detectChanges();

    expect(drawn()).not.toEqual(before);
  });

  it('[F2 8.4] has a text alternative that names where the same data is', async () => {
    await setup();

    expect(
      screen.getByRole('img', {
        name: 'Código QR para pagar. Contiene la misma dirección y el mismo monto de esta página.',
      }),
    ).toBeTruthy();
  });

  it('[F2 11.1] has a story', async () => {
    expect(stories.default.component).toBe(PaymentQr);
    await render(PaymentQr, { inputs: stories.Default.args });
    expect(drawn().length).toBeGreaterThan(20);
  });

  it('[F2 11.2] has no axe violations', async () => {
    const { container } = await setup();

    await expectNoAxeViolations(container);
  });
});
