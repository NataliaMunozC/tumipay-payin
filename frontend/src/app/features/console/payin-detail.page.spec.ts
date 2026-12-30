import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fireEvent, screen, within } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { FakeEventSource } from '../../../testing/fake-event-source';
import { errorInterceptor } from '../../core/error.interceptor';
import { HoldReason } from '../../data-access/api/models/hold-reason';
import { PayinDetail } from '../../data-access/api/models/payin-detail';
import { PayinTransaction } from '../../data-access/api/models/payin-transaction';
import { PayinDetailPage } from './payin-detail.page';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const OTHER_ID = '01890a5d-ac96-774b-bcce-b302099a8099';
const PAYMENT_URL = 'http://localhost:4200/pay/demo-token';
const NOT_FOUND = 'No encontramos esta orden.';

const transaction = (changes: Partial<PayinTransaction> = {}): PayinTransaction => ({
  tx_hash: '0xcurrent',
  block: 9001,
  from_address: '0xpayer',
  amount: '1250500000',
  confirmations: 3,
  reverted: false,
  explorer_url: 'https://explorer.example/tx/0xcurrent',
  ...changes,
});
const detail = (changes: Partial<PayinDetail> = {}): PayinDetail => ({
  payin_id: ID,
  client_order_id: 'order-1',
  amount: '1250500000',
  decimals: 6,
  asset: 'USDC',
  network: 'POLYGON',
  status: 'DETECTED',
  hold_reason: null,
  confirmations: 3,
  required_confirmations: 5,
  created_at: '2026-12-30T17:05:00Z',
  version: 7,
  reference: 'PAY-DEMO000001',
  payment_url: PAYMENT_URL,
  deposit_address: '0xdeposit',
  expires_at: '2026-12-30T17:36:00Z',
  history: [
    { status: 'CREATED', changed_at: '2026-12-30T17:05:00Z' },
    { status: 'AWAITING_PAYMENT', changed_at: '2026-12-30T17:06:01Z' },
    { status: 'DETECTED', changed_at: '2026-12-30T17:07:02Z' },
    { status: 'AWAITING_PAYMENT', changed_at: '2026-12-30T17:08:03Z' },
    { status: 'DETECTED', changed_at: '2026-12-30T17:09:04Z' },
  ],
  transactions: [
    transaction(),
    transaction({
      tx_hash: '0xreverted',
      block: 8000,
      from_address: '0xother',
      amount: '1000000',
      confirmations: 1,
      reverted: true,
      explorer_url: 'https://explorer.example/tx/0xreverted',
    }),
  ],
  ...changes,
});

const LOADING = 'Cargando…';
const FAILED = 'No pudimos cargar los datos.';
const OUTDATED = 'No pudimos actualizar. Los datos pueden estar desactualizados.';

/** The date as the person reads it, in the time zone of the browser. */
function local(iso: string, withSeconds = false): string {
  const date = new Date(iso);
  const two = (value: number) => String(value).padStart(2, '0');
  const day = `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;
  const time = `${two(date.getHours())}:${two(date.getMinutes())}`;
  return `${day} ${time}${withSeconds ? `:${two(date.getSeconds())}` : ''}`;
}

describe('PayinDetailPage', () => {
  beforeEach(() => FakeEventSource.install());
  afterEach(() => vi.unstubAllGlobals());

  async function setup(id = ID) {
    const copy = vi.fn((text: string) => text !== '');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'payins/:id', component: PayinDetailPage }]),
        { provide: Clipboard, useValue: { copy } },
      ],
    });
    const harness = await RouterTestingHarness.create(`/payins/${id}`);
    const backend = TestBed.inject(HttpTestingController);
    const stable = () => harness.fixture.whenStable();
    const request = (of = id) => backend.expectOne(`/api/payins/${of}`);
    const root: HTMLElement = harness.fixture.nativeElement;
    return { harness, stable, request, copy, root };
  }

  async function setupWith(body: PayinDetail) {
    const view = await setup();
    view.request().flush(body);
    await view.stable();
    return view;
  }

  const section = (name: string) => within(screen.getByRole('region', { name }));

  const liveRegion = () => document.querySelector('app-payin-detail-page [aria-live="polite"]');

  /** The description of a term of the summary. */
  const valueOf = (term: string) =>
    section('Resumen').getByText(term, { selector: 'dt' }).nextElementSibling?.textContent?.trim();

  it('[F3 7.4] has its heading before the data arrives', async () => {
    const { request } = await setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Detalle de la orden' })).toBeTruthy();
    request();
  });

  it('[F3 4.1] shows the data of the order', async () => {
    await setupWith(detail());

    expect(liveRegion()?.textContent?.trim()).toBe('Pago detectado');
    expect(valueOf('Monto')).toBe('1,250.50 USDC');
    expect(valueOf('Red')).toBe('POLYGON');
    expect(valueOf('Confirmaciones')).toBe('3 de 5');
    expect(valueOf('Creada')).toBe(local('2026-12-30T17:05:00Z'));
    expect(valueOf('Vence')).toBe(local('2026-12-30T17:36:00Z'));
    expect(screen.getByText('0xdeposit')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: `${PAYMENT_URL} (abre otra pestaña)` }).getAttribute('href'),
    ).toBe(PAYMENT_URL);
    expect(screen.queryByText(NOT_FOUND)).toBeNull();
  });

  it('[F3 4.1] shows an order that has no address, expiration or transactions yet', async () => {
    const { root } = await setupWith(
      detail({
        status: 'CREATED',
        confirmations: 0,
        deposit_address: null,
        expires_at: null,
        history: [{ status: 'CREATED', changed_at: '2026-12-30T17:05:00Z' }],
        transactions: [],
      }),
    );

    expect(valueOf('Vence')).toBe('Aún sin asignar');
    expect(valueOf('Dirección de depósito')).toBe('Aún sin asignar');
    expect(section('Transacciones').getByText('Aún no hay transacciones.')).toBeTruthy();
    await expectNoAxeViolations(root);
  });

  it('[F3 4.2] shows every state with its date, in order', async () => {
    await setupWith(detail());

    const list = section('Historial').getByRole('list');
    expect(list.tagName).toBe('OL');
    const changes = within(list)
      .getAllByRole('listitem')
      .map((item) => [
        item.querySelector('app-status-badge')?.textContent?.trim(),
        item.querySelector('time')?.textContent?.trim(),
      ]);
    expect(changes).toEqual([
      ['Preparando', local('2026-12-30T17:05:00Z', true)],
      ['Esperando pago', local('2026-12-30T17:06:01Z', true)],
      ['Pago detectado', local('2026-12-30T17:07:02Z', true)],
      ['Esperando pago', local('2026-12-30T17:08:03Z', true)],
      ['Pago detectado', local('2026-12-30T17:09:04Z', true)],
    ]);
  });

  it('[F3 4.3] shows every transaction, and marks the reverted ones with text', async () => {
    await setupWith(detail());

    const [current, reverted, ...others] = section('Transacciones').getAllByRole('listitem');
    expect(others).toEqual([]);
    const first = within(current);
    for (const text of ['0xcurrent', '9001', '0xpayer', '1,250.50 USDC', '3 de 5']) {
      expect(first.getByText(text)).toBeTruthy();
    }
    expect(first.getByRole('link', { name: /explorador/ }).getAttribute('href')).toBe(
      'https://explorer.example/tx/0xcurrent',
    );
    expect(first.queryByText('Revertida por la red')).toBeNull();

    const second = within(reverted);
    for (const text of ['0xreverted', '8000', '0xother', '1.00 USDC', '1 de 5']) {
      expect(second.getByText(text)).toBeTruthy();
    }
    expect(second.getByText('Revertida por la red')).toBeTruthy();
    expect(second.getByRole('link', { name: /explorador/ }).getAttribute('href')).toBe(
      'https://explorer.example/tx/0xreverted',
    );
  });

  it.each([
    ['Referencia', 'PAY-DEMO000001'],
    ['ID del pay-in', ID],
    ['Identificador de la orden', 'order-1'],
  ])('[F3 4.4] copies "%s" for support', async (label, value) => {
    const { copy } = await setupWith(detail());

    const support = section('Datos para soporte');
    expect(support.getByText(value)).toBeTruthy();
    fireEvent.click(support.getByRole('button', { name: `Copiar: ${label}` }));

    expect(copy).toHaveBeenCalledExactlyOnceWith(value);
  });

  it.each<[HoldReason, string]>([
    ['UNDERPAID', 'Pago insuficiente'],
    ['OVERPAID', 'Pago en exceso'],
    ['LATE', 'Pago tardío'],
    ['REVERTED', 'Pago revertido'],
  ])('[F3 4.5] an order under review for %s says "%s"', async (reason, text) => {
    await setupWith(detail({ status: 'ON_HOLD', hold_reason: reason }));

    expect(valueOf('Motivo')).toBe(text);
  });

  it('[F3 4.5] an order that is not under review has no reason', async () => {
    await setupWith(detail());

    expect(screen.queryByText('Motivo')).toBeNull();
  });

  it('[F3 4.7] says that the order was not found, and not that the link is invalid', async () => {
    const { request, stable, root } = await setup();

    request().flush(
      { code: 'PAYIN_NOT_FOUND', trace_id: 'bff-trace' },
      { status: 404, statusText: 'Not Found' },
    );
    await stable();

    expect(screen.getByText(NOT_FOUND)).toBeTruthy();
    expect(screen.queryByText('Este enlace no es válido.')).toBeNull();
    await expectNoAxeViolations(root);
  });

  it('[F3 4.1] opening another order removes the data of the previous one', async () => {
    const { harness, request, stable } = await setupWith(detail());

    await harness.navigateByUrl(`/payins/${OTHER_ID}`);
    await stable();
    expect(screen.queryByText('order-1')).toBeNull();

    request(OTHER_ID).flush(detail({ payin_id: OTHER_ID, client_order_id: 'order-2' }));
    await stable();
    expect(screen.getByText('order-2')).toBeTruthy();
  });

  it('[F3 4.7] an order opened after one that was not found is shown', async () => {
    const { harness, request, stable } = await setup();
    request().flush(
      { code: 'PAYIN_NOT_FOUND', trace_id: 'bff-trace' },
      { status: 404, statusText: 'Not Found' },
    );
    await stable();

    await harness.navigateByUrl(`/payins/${OTHER_ID}`);
    await stable();
    expect(screen.queryByText(NOT_FOUND)).toBeNull();

    request(OTHER_ID).flush(detail({ payin_id: OTHER_ID, client_order_id: 'order-2' }));
    await stable();
    expect(screen.getByText('order-2')).toBeTruthy();
  });

  it('[F3 4.1] a late response of the previous order does not replace the current one', async () => {
    const { harness, request, stable } = await setup();
    const late = request();

    await harness.navigateByUrl(`/payins/${OTHER_ID}`);
    request(OTHER_ID).flush(detail({ payin_id: OTHER_ID, client_order_id: 'order-2' }));
    if (!late.cancelled) {
      late.flush(detail());
    }
    await stable();

    expect(screen.getByText('order-2')).toBeTruthy();
    expect(screen.queryByText('order-1')).toBeNull();
  });

  it('[F3 6.1] [F3 6.7] announces a new state without a reload, and nothing if it is the same', async () => {
    const { request, stable } = await setup();
    // It exists before the data: screen readers only announce what changes in it.
    const region = liveRegion();
    expect(region?.textContent?.trim()).toBe('');
    request().flush(detail());
    await stable();
    const changed = vi.fn();
    const observer = new MutationObserver(changed);
    observer.observe(region!, { subtree: true, childList: true, characterData: true, attributes: true });

    FakeEventSource.latest.send('change', { version: 8 });
    request().flush(detail({ version: 8, confirmations: 4 }));
    await stable();
    expect(valueOf('Confirmaciones')).toBe('4 de 5');
    expect(changed).not.toHaveBeenCalled();

    FakeEventSource.latest.send('change', { version: 9 });
    request().flush(detail({ version: 9, confirmations: 5, status: 'CONFIRMED' }));
    await stable();
    expect(liveRegion()).toBe(region);
    expect(region?.textContent?.trim()).toBe('Confirmado, por acreditar');
    expect(changed).toHaveBeenCalled();
    observer.disconnect();
  });

  it('[F3 8.1] [F3 8.3] [F3 8.7] announces the wait and the error, and retries without losing the focus', async () => {
    const { request, stable, root } = await setup();
    const status = screen.getByRole('status');
    expect(status.textContent).toContain(LOADING);
    await expectNoAxeViolations(root);

    request().error(new ProgressEvent('error'));
    await stable();
    expect(status.textContent).toContain(FAILED);
    await expectNoAxeViolations(root);

    const retry = screen.getByRole('button', { name: 'Reintentar' });
    retry.focus();
    fireEvent.click(retry);
    await stable();
    expect(status.textContent).toContain(LOADING);
    expect(document.activeElement).toBe(retry);
    request().flush(detail());
    await stable();

    expect(screen.getByText('order-1')).toBeTruthy();
    expect(status.textContent?.trim()).toBe('');
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('[F3 8.4] warns while its requests fail, and keeps the data', async () => {
    const { request, stable, root } = await setupWith(detail());
    const status = screen.getByRole('status');
    FakeEventSource.latest.send('change', { version: 8 });
    request().error(new ProgressEvent('error'));
    await stable();

    expect(status.textContent).toContain(OUTDATED);
    expect(screen.getByText('order-1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    await expectNoAxeViolations(root);

    // A late message does not confirm the newest version, so the warning stays.
    FakeEventSource.latest.send('change', { version: 7 });
    await stable();
    expect(status.textContent).toContain(OUTDATED);
  });

  it('[F3 8.3] an order that was not found offers no retry', async () => {
    const { request, stable } = await setup();
    request().flush(
      { code: 'PAYIN_NOT_FOUND', trace_id: 'bff-trace' },
      { status: 404, statusText: 'Not Found' },
    );
    await stable();

    expect(screen.getByRole('status').textContent?.trim()).toBe('');
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });

  it('[F3 8.7] has no axe violations', async () => {
    const { root } = await setupWith(detail({ status: 'ON_HOLD', hold_reason: 'REVERTED' }));

    await expectNoAxeViolations(root);
  });
});
