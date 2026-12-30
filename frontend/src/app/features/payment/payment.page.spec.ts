import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { fireEvent, render, screen, within } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { FakeEventSource } from '../../../testing/fake-event-source';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { errorInterceptor } from '../../core/error.interceptor';
import { HoldReason } from '../../data-access/api/models/hold-reason';
import { HOLD_REASON } from '../../data-access/api/models/hold-reason-array';
import { PayinStatus } from '../../data-access/api/models/payin-status';
import { PAYIN_STATUS } from '../../data-access/api/models/payin-status-array';
import { PaymentView } from '../../data-access/api/models/payment-view';
import { PaymentQr } from '../../shared/ui/payment-qr';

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
const URI = `ethereum:0xc0de@11155111/transfer?address=${ADDRESS}&uint256=1234567890123456789`;
/** As the BFF sends it: with everything needed to pay. */
const payable = (changes: Partial<PaymentView> = {}) =>
  awaiting({ payment_uri: URI, expires_at: '2026-12-29T12:30:00Z', ...changes });
const created = () => awaiting({ status: 'CREATED', version: 1, deposit_address: null });
/** An order whose transfer was seen. It keeps the address, as the BFF does. */
const paid = (status: PayinStatus, confirmations = 12) =>
  awaiting({ status, confirmations, version: 9, tx_hash: HASH, explorer_url: EXPLORER_URL });

/** The network reverted the transfer. The rest is there to prove that the page does not show it. */
const reorged = () =>
  awaiting({
    version: 10,
    reorg_detected: true,
    payment_uri: URI,
    expires_at: '2026-12-29T12:30:00Z',
  });
const held = (hold_reason: HoldReason) => ({ ...paid('ON_HOLD'), hold_reason });

// Copied by hand from docs/diagramas.md.
const REORG =
  'La red revirtió la transferencia que habíamos detectado. No vuelvas a pagar todavía: revisa tu wallet o contacta a soporte.';
const STALE =
  'No pudimos actualizar el estado. Puede estar desactualizado; seguimos intentando.';
const HOLD_REASONS: [HoldReason, string][] = [
  ['UNDERPAID', 'Tu pago está en revisión: recibimos menos del monto indicado. Contacta a soporte con esta referencia.'],
  ['OVERPAID', 'Tu pago está en revisión: recibimos más del monto indicado. Contacta a soporte con esta referencia.'],
  ['LATE', 'Tu pago está en revisión: llegó después del vencimiento. Contacta a soporte con esta referencia.'],
  ['REVERTED', 'Tu pago está en revisión: la red revirtió la transferencia. No vuelvas a pagar todavía: contacta a soporte con esta referencia.'],
];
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
  async function setup(deferBlockBehavior = DeferBlockBehavior.Playthrough) {
    const copy = vi.fn((text: string) => text !== '');
    const view = await render(App, {
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: Clipboard, useValue: { copy } },
      ],
      routes,
      // By default `@defer` blocks do not load, and "no QR code" would prove nothing.
      deferBlockBehavior,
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

  type OpenPage = Awaited<ReturnType<typeof setup>>;

  /** The BFF reports a change through the channel. */
  async function push(page: OpenPage, payment: PaymentView) {
    FakeEventSource.latest.send('payment', payment);
    await page.fixture.whenStable();
  }

  /** The channel is lost and the request that replaces it fails too. */
  async function loseConnection(page: OpenPage) {
    FakeEventSource.latest.fail();
    const request = await vi.waitFor(() => page.backend.expectOne(`/api/pay/${TOKEN}`));
    request.error(new ProgressEvent('error'));
    await page.fixture.whenStable();
  }

  async function setupStale() {
    const page = await setupWith(paid('DETECTED', 5));
    await loseConnection(page);
    return page;
  }

  async function setupFailedFirstRequest() {
    const page = await setup();
    page.request.error(new ProgressEvent('error'));
    await page.fixture.whenStable();
    return page;
  }

  const announcer = (page: OpenPage) => {
    const region = page.container.querySelector('[aria-live="polite"]');
    if (!region) throw new Error('There is no live region');
    return region;
  };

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

  it('[6.3] an order that stops existing does not keep its last state', async () => {
    const page = await setupWith(paid('SETTLED'));
    expect(screen.getByText('Pago completado')).toBeTruthy();

    FakeEventSource.latest.fail();
    const request = await vi.waitFor(() => page.backend.expectOne(`/api/pay/${TOKEN}`));
    request.flush(
      { code: 'PAYIN_NOT_FOUND', trace_id: 'bff-trace' },
      { status: 404, statusText: 'Not Found' },
    );
    await page.fixture.whenStable();

    expect(screen.getByText(/Este enlace no es válido/)).toBeTruthy();
    expect(screen.queryByText('Pago completado')).toBeNull();
    expect(announcer(page).textContent?.trim()).toBe('');
    expect(screen.queryByText(/PAY-DEMO000001/)).toBeNull();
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

  it('[F2 9.2] every hold reason has a case below', () => {
    expect(HOLD_REASONS.map(([reason]) => reason).sort()).toEqual([...HOLD_REASON].sort());
  });

  it.each(HOLD_REASONS)('[F2 9.2] ON_HOLD explains its reason: %s', async (reason, message) => {
    await setupWith(held(reason));

    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByText('Tu pago está en revisión.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Copiar: Referencia' })).toBeTruthy();
  });

  it('[F2 3.7] [F2 3.8] [F2 3.10] a reorg shows its notice and the reference, and nothing to pay', async () => {
    const { container, copy } = await setupWith(reorged());

    expect(screen.getByText(REORG)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar: Referencia' }));
    expect(copy).toHaveBeenCalledExactlyOnceWith('PAY-DEMO000001');

    expect(screen.queryByText('Envía el monto exacto por la red indicada.')).toBeNull();
    expect(screen.queryByText('Datos para el pago')).toBeNull();
    expect(container.textContent).not.toContain('1.234567890123456789');
    expect(container.innerHTML).not.toContain(ADDRESS);
  });

  const findQr = () => screen.findByRole('img', { name: /^Código QR/ });

  it('[F2 8.3] [F2 8.5] shows the QR code next to the copyable amount and address', async () => {
    const { fixture } = await setupWith(payable());

    expect(await findQr()).toBeTruthy();
    const qr = fixture.debugElement.query(By.directive(PaymentQr)).componentInstance as PaymentQr;
    expect(qr.uri()).toBe(URI);
    expect(screen.getByText('1.234567890123456789 USDC')).toBeTruthy();
    expect(screen.getByText(ADDRESS)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copiar: Monto' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copiar: Dirección de depósito' })).toBeTruthy();
  });

  it('says so when the QR code cannot be downloaded, and keeps the amount and address', async () => {
    const page = await setup(DeferBlockBehavior.Manual);
    page.request.flush(payable());
    await page.fixture.whenStable();

    const [block] = await page.fixture.getDeferBlocks();
    await block?.render(DeferBlockState.Error);

    expect(
      screen.getByText('No pudimos cargar el código QR. Usa el monto y la dirección.'),
    ).toBeTruthy();
    expect(screen.getByText(ADDRESS)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copiar: Monto' })).toBeTruthy();
  });

  it('[F2 7.1] [F2 7.5] shows the countdown outside the live region', async () => {
    const page = await setupWith(payable());

    const timer = screen.getByRole('timer');
    expect(timer.textContent).toMatch(/Tiempo para pagar: (30:00|29:5\d)/);
    expect(announcer(page).contains(timer)).toBe(false);
    expect(timer.closest('[aria-live], [role="status"]')).toBeNull();
  });

  it('[F2 7.3] [F2 7.4] zero asks the BFF once, and only the BFF says that it expired', async () => {
    const page = await setupWith(payable({ expires_at: '2026-12-29T12:00:00Z' }));
    expect(screen.getByRole('timer').textContent?.trim()).toBe('Comprobando la orden…');

    const request = await vi.waitFor(() => page.backend.expectOne(`/api/pay/${TOKEN}`));
    request.flush(
      payable({ expires_at: '2026-12-29T12:00:00Z', server_time: '2026-12-29T12:00:01Z' }),
    );
    await page.fixture.whenStable();
    expect(screen.getByText('Esperando pago')).toBeTruthy();
    expect(screen.queryByText('Vencida')).toBeNull();
    // More than one second of the countdown.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    page.backend.expectNone(`/api/pay/${TOKEN}`);

    await push(page, payable({ status: 'EXPIRED', version: 3 }));
    expect(screen.getByText('Vencida')).toBeTruthy();
  });

  it.each<[string, () => PaymentView]>([
    ['a reorg', reorged],
    ['EXPIRED', () => payable({ status: 'EXPIRED', version: 3 })],
    ['DETECTED', () => payable({ status: 'DETECTED', version: 3 })],
  ])('[F2 3.8] [F2 9.4] removes the QR code and the countdown after %s', async (_, next) => {
    // Starts with both, so their absence afterwards means something.
    const page = await setupWith(payable());
    await findQr();
    expect(screen.getByRole('timer')).toBeTruthy();

    await push(page, next());

    expect(screen.queryByRole('img', { name: /^Código QR/ })).toBeNull();
    expect(screen.queryByRole('timer')).toBeNull();
    expect(page.container.innerHTML).not.toContain('ethereum:');
  });

  it('[F2 11.2] no axe violations with the QR code and the countdown', async () => {
    const { container } = await setupWith(payable());
    await findQr();

    await expectNoAxeViolations(container);
  });

  it('[F2 3.7] the notice goes away when another transfer is detected', async () => {
    const page = await setupWith(reorged());

    await push(page, { ...paid('DETECTED', 1), version: 11 });

    expect(screen.queryByText(REORG)).toBeNull();
    expect(screen.getByText('Vimos tu transferencia. Aún no está confirmada.')).toBeTruthy();
  });

  it('[F2 6.7] [F2 6.9] warns about outdated data over the last state, until the next view', async () => {
    const page = await setupWith(paid('DETECTED', 5));
    const status = screen.getByRole('status');
    expect(status.textContent?.trim()).toBe('');

    await loseConnection(page);
    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent?.trim()).toBe(STALE);
    expect(screen.getByRole('progressbar', { name: 'Confirmaciones de la red 5 de 12' })).toBeTruthy();

    // The channel is tried again after one second.
    await vi.waitFor(() => expect(FakeEventSource.instances).toHaveLength(2), { timeout: 3000 });
    await push(page, paid('DETECTED', 5));
    expect(status.textContent?.trim()).toBe('');
  });

  it('[F2 6.8] a failed first request shows the warning next to the loading state', async () => {
    const page = await setup();
    const status = screen.getByRole('status');

    page.request.error(new ProgressEvent('error'));
    await page.fixture.whenStable();

    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent?.trim()).toBe(STALE);
    expect(screen.getByText(LOADING)).toBeTruthy();
  });

  it('[F2 6.13] announces each new state in one region that exists from the start', async () => {
    const page = await setup();
    const region = announcer(page);
    expect(page.container.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
    expect(region.textContent?.trim()).toBe('');

    page.request.flush(awaiting());
    await page.fixture.whenStable();
    expect(region.textContent).toContain('Esperando pago');

    await push(page, { ...paid('DETECTED', 0), version: 3 });
    expect(region.textContent).toContain('Pago detectado');
    expect(region.textContent).toContain('Vimos tu transferencia. Aún no está confirmada.');

    // The same state as at the beginning, but not the same news.
    await push(page, reorged());
    expect(region.textContent).toContain(REORG);

    await push(page, { ...held('LATE'), version: 11 });
    expect(region.textContent).toContain('llegó después del vencimiento');
    expect(announcer(page)).toBe(region);
  });

  it('[F2 6.14] a new version of the same state does not touch the region', async () => {
    const page = await setupWith({ ...paid('DETECTED', 1), version: 3 });
    const changes = vi.fn();
    new MutationObserver(changes).observe(announcer(page), {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    });

    await push(page, { ...paid('DETECTED', 2), version: 4 });

    // The page did change, outside the region.
    expect(screen.getByRole('progressbar', { name: 'Confirmaciones de la red 2 de 12' })).toBeTruthy();
    expect(changes).not.toHaveBeenCalled();

    await push(page, { ...paid('CONFIRMED'), version: 5 });
    // Proves that the observer works.
    expect(changes).toHaveBeenCalled();
  });

  describe.each<[string, () => Promise<OpenPage>]>([
    ['loading', setup],
    ['loading, after a failure', setupFailedFirstRequest],
    ['unknown link', setupUnknown],
    ['CREATED', () => setupWith(created())],
    ['AWAITING_PAYMENT', () => setupWith(awaiting())],
    ['DETECTED', () => setupWith(paid('DETECTED', 5))],
    ['CONFIRMED', () => setupWith(paid('CONFIRMED'))],
    ['SETTLED', () => setupWith(paid('SETTLED'))],
    ['EXPIRED', () => setupWith(awaiting({ status: 'EXPIRED' }))],
    ['ON_HOLD', () => setupWith(paid('ON_HOLD'))],
    ['FAILED', () => setupWith(paid('FAILED'))],
    ['reorg', () => setupWith(reorged())],
    ['outdated data', setupStale],
    ...HOLD_REASONS.map(([reason]) => [reason, () => setupWith(held(reason))] as [string, () => Promise<OpenPage>]),
  ])('%s', (name, open) => {
    it('[7.12] the test environment notice is visible, without a dismiss action', async () => {
      await open();

      // `getByText` also fails if the notice appears twice.
      expect(screen.getByText(NOTICE).closest('.sr-only, [aria-hidden], [hidden]')).toBeNull();
      expect(screen.queryByRole('button', { name: /cerrar|ocultar|descartar/i })).toBeNull();
      expect(screen.queryByText(LOADING) !== null).toBe(name.startsWith('loading'));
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
