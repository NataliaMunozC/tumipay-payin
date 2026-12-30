import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { fireEvent, render, screen, within } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { FakeEventSource } from '../../../testing/fake-event-source';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { errorInterceptor } from '../../core/error.interceptor';
import { PayinStatus } from '../../data-access/api/models/payin-status';
import { PAYIN_STATUS } from '../../data-access/api/models/payin-status-array';
import { PaymentView } from '../../data-access/api/models/payment-view';

const TOKEN = 'demo-token';
const ADDRESS = '0x52908400098527886E0F7030069857D2E4169EE7';
// Invented: it belongs to no real transaction.
const HASH = '0xaaaabbbbccccddddeeeeffff0000111122223333444455556666777788889999';
const EXPLORER_URL = `https://etherscan.io/tx/${HASH}`;
const NOTICE = 'Entorno de prueba: la transacción es simulada. No envíes fondos reales.';
const LOADING = 'Cargando la orden…';

const awaiting = (changes: Partial<PaymentView> = {}): PaymentView => ({
  reference: 'PAY-DEMO000001',
  status: 'AWAITING_PAYMENT',
  version: 2,
  amount: '1234567890123456789',
  asset: 'USDC',
  decimals: 18,
  network: 'ETHEREUM',
  deposit_address: ADDRESS,
  confirmations: 0,
  required_confirmations: 12,
  server_time: '2026-12-29T12:00:00Z',
  reorg_detected: false,
  ...changes,
});
const created = () => awaiting({ status: 'CREATED', version: 1, deposit_address: null });
/** An order whose transfer was seen. It keeps the address, as the BFF does. */
const paid = (status: PayinStatus, confirmations = 12) =>
  awaiting({ status, confirmations, version: 9, tx_hash: HASH, explorer_url: EXPLORER_URL });

// Copied by hand from docs/diagramas.md.
const UNSUCCESSFUL: [PayinStatus, string, string][] = [
  [
    'EXPIRED',
    'Vencida',
    'La orden venció. No envíes fondos. Si ya enviaste, contacta a soporte con esta referencia.',
  ],
  ['ON_HOLD', 'En revisión', 'Tu pago está en revisión.'],
  ['FAILED', 'Error', 'No pudimos procesar la orden. Contacta a soporte.'],
];

describe('PaymentPage', () => {
  beforeEach(() => FakeEventSource.install());
  afterEach(() => vi.unstubAllGlobals());

  /** Opens the link through the real routes, as the payer does. */
  async function setup() {
    const copy = vi.fn((text: string) => text !== '');
    const view = await render(App, {
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: Clipboard, useValue: { copy } },
      ],
      routes,
      initialRoute: `/pay/${TOKEN}`,
    });
    const backend = TestBed.inject(HttpTestingController);
    const request = await vi.waitFor(() => backend.expectOne(`/api/pay/${TOKEN}`));
    return { ...view, backend, copy, request, router: TestBed.inject(Router) };
  }

  async function setupWith(payment: PaymentView) {
    const view = await setup();
    view.request.flush(payment);
    await view.fixture.whenStable();
    return view;
  }

  async function setupUnknown() {
    const view = await setup();
    view.request.flush(
      { code: 'PAYIN_NOT_FOUND', trace_id: 'bff-trace' },
      { status: 404, statusText: 'Not Found' },
    );
    await view.fixture.whenStable();
    return view;
  }

  const referrer = () => document.querySelector('meta[name="referrer"]');

  it('[6.2] /pay/:token opens without a session', async () => {
    const { backend, router } = await setupWith(awaiting());

    expect(router.url).toBe(`/pay/${TOKEN}`);
    expect(screen.getByText(ADDRESS)).toBeTruthy();
    backend.expectNone('/api/session');
  });

  it('[6.2] opening another link shows the other order', async () => {
    const { backend, fixture, router } = await setupWith(awaiting());

    await router.navigateByUrl('/pay/other-token');
    const request = await vi.waitFor(() => backend.expectOne('/api/pay/other-token'));
    request.flush(awaiting({ reference: 'PAY-DEMO000002', version: 1 }));
    await fixture.whenStable();

    expect(screen.getByText('Referencia: PAY-DEMO000002')).toBeTruthy();
    expect(screen.queryByText('Referencia: PAY-DEMO000001')).toBeNull();
  });

  it('[6.3] an unknown token shows "Este enlace no es válido"', async () => {
    await setupUnknown();

    expect(screen.getByText(/Este enlace no es válido/)).toBeTruthy();
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('[6.4] extra private fields in a stubbed response never reach the page', async () => {
    const extra = {
      payin_id: 'private-payin-id',
      client_order_id: 'private-order-id',
      payer: { name: 'Private Name', email: 'private@example.com' },
    };
    const { container } = await setupWith({ ...awaiting(), ...extra });

    expect(container.textContent).toContain(ADDRESS);
    expect(container.innerHTML).not.toMatch(/private/i);
  });

  it('[6.6] adds the no-referrer meta tag and removes it on leaving', async () => {
    expect(referrer()).toBeNull();
    const { router } = await setup();
    expect(referrer()?.getAttribute('content')).toBe('no-referrer');

    await router.navigateByUrl('/login');

    expect(referrer()).toBeNull();
  });

  it('[7.1] CREATED says the address is being prepared and shows none', async () => {
    // Even if the response had an address, this state must not show it.
    const { container } = await setupWith({ ...created(), deposit_address: ADDRESS });

    expect(screen.getByText('Estamos preparando tu dirección de pago.')).toBeTruthy();
    expect(container.innerHTML).not.toContain(ADDRESS);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('[7.2] AWAITING_PAYMENT shows the exact amount, asset, network and full address', async () => {
    await setupWith(awaiting());

    expect(screen.getByText('1.234567890123456789 USDC')).toBeTruthy();
    expect(screen.getByText('ETHEREUM')).toBeTruthy();
    expect(screen.getByText(ADDRESS).closest('.sr-only, [aria-hidden]')).toBeNull();
    expect(screen.queryByText(LOADING)).toBeNull();
  });

  // jsdom does not turn Enter into a click: a native, focusable button is what guarantees it.
  it.each([
    ['Copiar: Monto', '1.234567890123456789'],
    ['Copiar: Dirección de depósito', ADDRESS],
  ])('[7.3] [11.1] can be copied with the keyboard: %s', async (name, value) => {
    const { copy } = await setupWith(awaiting());
    const button = screen.getByRole('button', { name });

    expect(button.tagName).toBe('BUTTON');
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);

    expect(copy).toHaveBeenCalledExactlyOnceWith(value);
  });

  it('[7.4] warns about another network or asset', async () => {
    await setupWith(awaiting({ asset: 'USDT', network: 'POLYGON' }));

    expect(
      screen.getByText(
        'Envía solo USDT por la red POLYGON. Si usas otra red u otro activo, puedes perder los fondos.',
      ),
    ).toBeTruthy();
  });

  it('[7.5] DETECTED says the transfer is not confirmed and shows progress', async () => {
    const { container } = await setupWith(paid('DETECTED', 5));

    expect(screen.getByText('Vimos tu transferencia. Aún no está confirmada.')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Confirmaciones de la red 5 de 12' })).toBeTruthy();
    expect(container.innerHTML).not.toContain(ADDRESS);
  });

  it.each(PAYIN_STATUS.filter((status) => status !== 'DETECTED'))(
    '[7.5] shows the progress only in DETECTED: %s',
    async (status) => {
      await setupWith(paid(status));

      expect(screen.queryByRole('progressbar')).toBeNull();
    },
  );

  it('[7.6] CONFIRMED says crediting is pending', async () => {
    const { container } = await setupWith(paid('CONFIRMED'));

    expect(
      screen.getByText('La red confirmó tu pago. Falta acreditarlo al comercio.'),
    ).toBeTruthy();
    expect(container.innerHTML).not.toContain(ADDRESS);
  });

  it('[7.7] SETTLED says the payment is complete and shows its summary', async () => {
    const { container } = await setupWith(paid('SETTLED'));

    expect(screen.getByText('Pago completado')).toBeTruthy();
    expect(screen.getByText('El pago fue acreditado al comercio.')).toBeTruthy();
    const summary = within(screen.getByRole('region', { name: 'Resumen del pago' }));
    expect(summary.getByText('1.234567890123456789 USDC')).toBeTruthy();
    expect(summary.getByText('ETHEREUM')).toBeTruthy();
    expect(summary.getByText('PAY-DEMO000001')).toBeTruthy();
    expect(summary.getByText(HASH)).toBeTruthy();
    expect(container.innerHTML).not.toContain(ADDRESS);
  });

  it.each(PAYIN_STATUS.filter((status) => status !== 'SETTLED'))(
    '[7.8] no other state contains the completed message: %s',
    async (status) => {
      const { container } = await setupWith(paid(status));

      expect(container.querySelector(`[data-status="${status}"]`)).toBeTruthy();
      expect(container.textContent).not.toMatch(/completado|fue acreditado|resumen del pago/i);
    },
  );

  it.each<PayinStatus>(['DETECTED', 'CONFIRMED', 'SETTLED', 'ON_HOLD', 'FAILED'])(
    '[7.9] shows the hash with its explorer link whenever a transaction exists: %s',
    async (status) => {
      await setupWith(paid(status));

      expect(screen.getByText(HASH)).toBeTruthy();
      const link = screen.getByRole('link', { name: /Ver en el explorador/ });
      expect(link.getAttribute('href')).toBe(EXPLORER_URL);
    },
  );

  it.each<PayinStatus>(['AWAITING_PAYMENT', 'EXPIRED', 'ON_HOLD', 'FAILED'])(
    '[7.9] shows nothing when there is no transaction: %s',
    async (status) => {
      await setupWith(awaiting({ status, tx_hash: null, explorer_url: null }));

      expect(screen.queryByText('Hash de la transacción')).toBeNull();
      expect(screen.queryByRole('link')).toBeNull();
    },
  );

  it.each(UNSUCCESSFUL)(
    '[7.10] shows the badge, a message and the reference, without the deposit address: %s',
    async (status, label, message) => {
      const { container, copy } = await setupWith(awaiting({ status }));

      expect(container.querySelector('[data-status]')?.textContent?.trim()).toBe(label);
      expect(screen.getByText(message)).toBeTruthy();
      expect(screen.getByText('PAY-DEMO000001')).toBeTruthy();
      expect(container.innerHTML).not.toContain(ADDRESS);

      fireEvent.click(screen.getByRole('button', { name: 'Copiar: Referencia' }));
      expect(copy).toHaveBeenCalledExactlyOnceWith('PAY-DEMO000001');
    },
  );

  describe.each([
    ['loading', setup],
    ['unknown link', setupUnknown],
    ['CREATED', () => setupWith(created())],
    ['AWAITING_PAYMENT', () => setupWith(awaiting())],
    ['DETECTED', () => setupWith(paid('DETECTED', 5))],
    ['CONFIRMED', () => setupWith(paid('CONFIRMED'))],
    ['SETTLED', () => setupWith(paid('SETTLED'))],
    ['EXPIRED', () => setupWith(awaiting({ status: 'EXPIRED' }))],
    ['ON_HOLD', () => setupWith(paid('ON_HOLD'))],
    ['FAILED', () => setupWith(paid('FAILED'))],
  ])('%s', (name, open) => {
    it('[7.12] the test environment notice is visible, without a dismiss action', async () => {
      await open();

      // `getByText` also fails if the notice appears twice.
      expect(screen.getByText(NOTICE).closest('.sr-only, [aria-hidden], [hidden]')).toBeNull();
      expect(screen.queryByRole('button', { name: /cerrar|ocultar|descartar/i })).toBeNull();
      expect(screen.queryByText(LOADING) !== null).toBe(name === 'loading');
    });

    it('[11.2] no axe violations', async () => {
      const { container } = await open();

      await expectNoAxeViolations(container);
    });
  });

  it('[7.12] the notice sits next to the address', async () => {
    await setupWith(awaiting());

    const address = screen.getByText(ADDRESS).closest('app-address-display');
    expect(address?.previousElementSibling?.textContent).toContain(NOTICE);
  });
});
