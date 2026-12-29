import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { fireEvent, render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { errorInterceptor } from '../../core/error.interceptor';
import { PaymentView } from '../../data-access/api/models/payment-view';

const TOKEN = 'demo-token';
const ADDRESS = '0x52908400098527886E0F7030069857D2E4169EE7';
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
  ...changes,
});
const created = () => awaiting({ status: 'CREATED', version: 1, deposit_address: null });

describe('PaymentPage', () => {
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

  describe.each([
    ['loading', setup],
    ['unknown link', setupUnknown],
    ['CREATED', () => setupWith(created())],
    ['AWAITING_PAYMENT', () => setupWith(awaiting())],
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
