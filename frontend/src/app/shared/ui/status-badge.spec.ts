import { render, screen } from '@testing-library/angular';
import globalCss from '../../../styles.css' with { loader: 'text' };
import tokensCss from '../../../styles/tokens.css' with { loader: 'text' };
import { expectNoAxeViolations } from '../../../testing/axe';
import { PayinStatus } from '../../data-access/api/models/payin-status';
import { PAYIN_STATUS } from '../../data-access/api/models/payin-status-array';
import { StatusBadge } from './status-badge';
import * as stories from './status-badge.stories';
import { STATUS_PRESENTATION } from './status-presentation';

// Copied by hand from docs/diagramas.md: a change to the protected map must fail here.
const EXPECTED: [PayinStatus, string, string, string, string][] = [
  ['CREATED', 'Preparando', 'neutral', 'spinner', 'Estamos preparando tu dirección de pago.'],
  [
    'AWAITING_PAYMENT',
    'Esperando pago',
    'waiting',
    'clock',
    'Envía el monto exacto por la red indicada.',
  ],
  [
    'DETECTED',
    'Pago detectado',
    'progress',
    'search',
    'Vimos tu transferencia. Aún no está confirmada.',
  ],
  [
    'CONFIRMED',
    'Confirmado, por acreditar',
    'progress',
    'check',
    'La red confirmó tu pago. Falta acreditarlo al comercio.',
  ],
  [
    'SETTLED',
    'Pago completado',
    'success',
    'double-check',
    'El pago fue acreditado al comercio.',
  ],
  [
    'EXPIRED',
    'Vencida',
    'neutral',
    'clock-off',
    'La orden venció. No envíes fondos. Si ya enviaste, contacta a soporte con esta referencia.',
  ],
  ['ON_HOLD', 'En revisión', 'warning', 'pause', 'Tu pago está en revisión.'],
  ['FAILED', 'Error', 'error', 'alert', 'No pudimos procesar la orden. Contacta a soporte.'],
];

// Copied by hand from docs/design-system.md: text and background.
const COLORS: [string, string, string][] = [
  ['neutral', '#374151', '#e5e7eb'],
  ['waiting', '#3d0f72', '#e9e6f6'],
  ['progress', '#1e40af', '#dbeafe'],
  ['success', '#166534', '#dcfce7'],
  ['warning', '#92400e', '#fef3c7'],
  ['error', '#991b1b', '#fee2e2'],
];

function token(name: string): string {
  const value = new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6});`).exec(tokensCss)?.[1];
  if (!value) {
    throw new Error(`Missing token: ${name}`);
  }
  return value;
}

/** Relative luminance, as WCAG defines it. */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** The declarations of a rule in styles.css. */
function rule(selector: string): string {
  const start = globalCss.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  return globalCss.slice(start, globalCss.indexOf('}', start));
}

describe('StatusBadge', () => {
  async function setup(status: PayinStatus) {
    const view = await render(StatusBadge, { inputs: { status } });
    const badge = view.container.querySelector('[data-status]');
    const icon = view.container.querySelector('svg');
    if (!badge || !icon) {
      throw new Error('The badge or its icon is missing');
    }
    return { ...view, badge, icon };
  }

  it('[7.11] covers the 8 states', () => {
    expect(EXPECTED.map(([status]) => status)).toEqual(PAYIN_STATUS);
  });

  it.each(EXPECTED)(
    '[7.11] shows the label, icon and color token defined in docs/diagramas.md: %s',
    async (status, label, color, iconName, message) => {
      const { badge, icon } = await setup(status);

      expect(badge.textContent?.trim()).toBe(label);
      expect(screen.getByText(label)).toBeTruthy();
      expect(badge.classList).toContain(`text-status-${color}`);
      expect(badge.classList).toContain(`bg-status-${color}-soft`);
      expect(icon.getAttribute('data-icon')).toBe(iconName);
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(STATUS_PRESENTATION[status].message).toBe(message);
    },
  );

  it('[7.11] draws a different icon for each state', async () => {
    const { icon, fixture } = await setup('CREATED');
    const drawings = new Set<string | null | undefined>();
    for (const status of PAYIN_STATUS) {
      fixture.componentRef.setInput('status', status);
      fixture.detectChanges();
      drawings.add(icon.querySelector('path')?.getAttribute('d'));
    }

    expect(drawings.size).toBe(8);
    expect(drawings).not.toContain(null);
    expect(drawings).not.toContain(undefined);
  });

  it('[7.8] only SETTLED uses the success color and the completed label', () => {
    const using = (text: string) =>
      PAYIN_STATUS.filter((status) => JSON.stringify(STATUS_PRESENTATION[status]).includes(text));

    expect(using('status-success')).toEqual(['SETTLED']);
    expect(using('completado')).toEqual(['SETTLED']);
  });

  it.each(PAYIN_STATUS)('only the CREATED icon spins, unless motion is reduced: %s', async (status) => {
    const { icon } = await setup(status);

    expect(icon.classList.contains('animate-spin')).toBe(status === 'CREATED');
    expect(icon.classList.contains('motion-reduce:animate-none')).toBe(status === 'CREATED');
  });

  it.each(COLORS)(
    '[11.2] each text and background pair in tokens.css reaches a 4.5:1 contrast: %s',
    (name, text, background) => {
      expect(token(`status-${name}`)).toBe(text);
      expect(token(`status-${name}-soft`)).toBe(background);
      expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('field errors use the status-error color, readable on the page and on white', () => {
    expect(rule('.field-error')).toContain('text-status-error');
    expect(rule(".field[aria-invalid='true']")).toContain('border-status-error');
    expect(contrast(token('status-error'), token('brand-50'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('status-error'), token('white'))).toBeGreaterThanOrEqual(4.5);
  });

  it('[12.3] has one story per PayinStatus', () => {
    const { default: meta, ...all } = stories;

    expect(meta.component).toBe(StatusBadge);
    // A module lists its exports in alphabetical order.
    const documented = Object.values(all).map((story) => story.args?.status);
    expect(documented.sort()).toEqual([...PAYIN_STATUS].sort());
  });

  it.each(PAYIN_STATUS)('[11.2] has no axe violations: %s', async (status) => {
    const { container } = await setup(status);

    await expectNoAxeViolations(container);
  });
});
