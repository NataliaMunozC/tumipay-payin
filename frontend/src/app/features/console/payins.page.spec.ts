import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fireEvent, screen, within } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { errorInterceptor } from '../../core/error.interceptor';
import { PayinPage } from '../../data-access/api/models/payin-page';
import { PayinSummary } from '../../data-access/api/models/payin-summary';
import { PayinsPage } from './payins.page';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const LAST = '01890a5d-ac96-774b-bcce-b302099a8099';

const order = (changes: Partial<PayinSummary> = {}): PayinSummary => ({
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
  ...changes,
});
const page = (changes: Partial<PayinPage> = {}): PayinPage => ({
  items: [order()],
  next_after: null,
  previous_before: null,
  server_time: '2026-12-30T18:00:00Z',
  ...changes,
});
const pair = (network: string) => ({
  network,
  decimals: 6,
  required_confirmations: 5,
});
const CATALOG = {
  assets: [
    { asset: 'USDC', networks: [pair('ETHEREUM'), pair('POLYGON')] },
    { asset: 'USDT', networks: [pair('ETHEREUM'), pair('POLYGON')] },
  ],
};

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Stub {}

describe('PayinsPage', () => {
  async function setup(url = '/payins') {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'payins', component: PayinsPage },
          { path: 'other', component: Stub },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    const backend = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const stable = () => harness.fixture.whenStable();
    const catalog = async () => {
      backend.expectOne('/api/assets').flush(CATALOG);
      await stable();
    };
    /** The only pending request of the list, with the query that it sends. */
    const request = () => {
      const pending = backend.expectOne(({ url }) => url === '/api/payins');
      const { params } = pending.request;
      const query = Object.fromEntries(params.keys().map((key) => [key, params.get(key)]));
      const answer = async (body: PayinPage) => {
        pending.flush(body);
        await stable();
      };
      const reject = async (field: string) => {
        pending.flush(
          {
            code: 'VALIDATION_ERROR',
            trace_id: 'bff-trace',
            field_errors: [{ field, code: 'UNSUPPORTED_VALUE' }],
          },
          { status: 400, statusText: 'Bad Request' },
        );
        await stable();
      };
      return { query, answer, reject, pending };
    };
    const noRequest = () => backend.expectNone(({ url }) => url === '/api/payins');
    const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
    const fill = (label: string, value: string) => {
      const control = field(label);
      const change = control.tagName === 'SELECT' ? fireEvent.change : fireEvent.input;
      change(control, { target: { value } });
    };
    const apply = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
      await stable();
    };
    const root: HTMLElement = harness.fixture.nativeElement;
    return {
      harness,
      router,
      stable,
      catalog,
      request,
      noRequest,
      field,
      fill,
      apply,
      root,
    };
  }

  it('[F3 2.1] [F3 2.6] shows the data of each order and links to its detail', async () => {
    const { catalog, request } = await setup();
    await catalog();
    await request().answer(page());

    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent?.trim());
    expect(headers).toEqual([
      'ID del pay-in',
      'Identificador de la orden',
      'Monto',
      'Red',
      'Estado',
      'Confirmaciones',
      'Creada',
    ]);
    const row = within(screen.getAllByRole('row')[1]);
    expect(row.getByRole('link', { name: ID }).getAttribute('href')).toBe(`/payins/${ID}`);
    expect(row.getByText('order-1')).toBeTruthy();
    expect(row.getByText('1,250.50 USDC')).toBeTruthy();
    expect(row.getByText('POLYGON')).toBeTruthy();
    expect(row.getByText('Pago detectado')).toBeTruthy();
    expect(row.getByText('3 de 5')).toBeTruthy();
    const local = new Date('2026-12-30T17:05:00Z');
    const two = (value: number) => String(value).padStart(2, '0');
    expect(
      row.getByText(
        `${two(local.getDate())}/${two(local.getMonth() + 1)}/2026 ${two(local.getHours())}:05`,
      ),
    ).toBeTruthy();
  });

  it('[F3 2.3] offers only the pages that exist, and asks for them by position', async () => {
    const { catalog, request, router, stable } = await setup('/payins?status=DETECTED');
    await catalog();
    await request().answer(page({ next_after: LAST }));
    expect(screen.queryByRole('link', { name: 'Anterior' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Siguiente' }));
    await stable();

    const second = request();
    expect(second.query).toEqual({ status: 'DETECTED', after: LAST });
    await second.answer(page({ previous_before: ID }));
    expect(screen.queryByRole('link', { name: 'Siguiente' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Anterior' }));
    await stable();

    expect(request().query).toEqual({ status: 'DETECTED', before: ID });
    expect(router.url).toBe(`/payins?status=DETECTED&before=${ID}`);
  });

  it('[F3 2.5] "Actualizar" asks for the same page again', async () => {
    const { catalog, request, stable } = await setup(`/payins?status=DETECTED&after=${LAST}`);
    await catalog();
    const first = request();
    await first.answer(page());

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    await stable();

    const second = request();
    expect(second.query).toEqual(first.query);
    await second.answer(page({ items: [order({ client_order_id: 'order-2' })] }));
    expect(screen.getByText('order-2')).toBeTruthy();
  });

  it('[F3 3.3] [F3 3.4] new filters go to the URL and return to the first page', async () => {
    const { catalog, request, router, fill, apply } = await setup(`/payins?after=${LAST}`);
    await catalog();
    await request().answer(page());

    fill('Estado', 'SETTLED');
    fill('Activo', 'USDT');
    fill('Red', 'ETHEREUM');
    fill('Buscar', ' order-1 ');
    await apply();

    expect(router.url).toBe('/payins?status=SETTLED&asset=USDT&network=ETHEREUM&q=order-1');
    expect(request().query).toEqual({
      status: 'SETTLED',
      asset: 'USDT',
      network: 'ETHEREUM',
      q: 'order-1',
    });
  });

  it('[F3 3.3] the back button restores the filters, the form and the orders', async () => {
    const { catalog, request, field, fill, apply, stable } = await setup('/payins?status=DETECTED');
    await catalog();
    await request().answer(page());
    fill('Estado', 'SETTLED');
    await apply();
    await request().answer(page({ items: [] }));

    TestBed.inject(Location).back();
    await vi.waitFor(() => expect(field('Estado').value).toBe('DETECTED'));
    await stable();

    expect(request().query).toEqual({ status: 'DETECTED' });
  });

  it('[F3 3.4] "Limpiar filtros" shows every order', async () => {
    const { catalog, request, router, field, stable } = await setup('/payins?q=order-1');
    await catalog();
    await request().answer(page());

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await stable();

    expect(router.url).toBe('/payins');
    expect(field('Buscar').value).toBe('');
    expect(request().query).toEqual({});
  });

  it('[F3 3.7] waits for the catalog to check an asset, and does not send an unknown one', async () => {
    const { catalog, request, noRequest } = await setup('/payins?asset=BTC&status=SETTLED');
    noRequest();

    await catalog();

    expect(request().query).toEqual({ status: 'SETTLED' });
  });

  it('[F3 3.3] opening a URL fills the whole form, also when the catalog arrives later', async () => {
    const { catalog, field } = await setup(
      '/payins?status=SETTLED&asset=USDT&network=ETHEREUM&from=2026-12-01&to=2026-12-30&q=order-1',
    );

    await catalog();

    const labels = ['Estado', 'Activo', 'Red', 'Desde', 'Hasta', 'Buscar'];
    expect(labels.map((label) => field(label).value)).toEqual([
      'SETTLED',
      'USDT',
      'ETHEREUM',
      '2026-12-01',
      '2026-12-30',
      'order-1',
    ]);
  });

  it('does not wait for the catalog without an asset or a network, nor ask twice', async () => {
    const { catalog, request, noRequest } = await setup('/payins?status=SETTLED');
    await request().answer(page());

    await catalog();

    noRequest();
  });

  it('[F3 3.7] if the catalog fails, the BFF checks the values of the URL', async () => {
    const { request, stable } = await setup('/payins?asset=BTC');
    TestBed.inject(HttpTestingController)
      .expectOne('/api/assets')
      .flush(
        { code: 'INTERNAL_ERROR', trace_id: 'bff-trace' },
        { status: 500, statusText: 'Error' },
      );
    await stable();

    expect(request().query).toEqual({ asset: 'BTC' });
  });

  it('[F3 3.5] sends the days as instants', async () => {
    const { catalog, request, fill, apply, router } = await setup();
    await catalog();
    await request().answer(page());

    fill('Desde', '2026-12-30');
    fill('Hasta', '2026-12-30');
    await apply();

    expect(router.url).toBe('/payins?from=2026-12-30&to=2026-12-30');
    expect(request().query).toEqual({
      created_from: new Date(2026, 11, 30).toISOString(),
      created_to: new Date(2026, 11, 31).toISOString(),
    });
  });

  it('[F3 3.6] a start day after the end day is an error of its field, and sends nothing', async () => {
    const { catalog, request, noRequest, fill, apply, field, router, root } = await setup();
    await catalog();
    await request().answer(page());

    fill('Desde', '2026-12-31');
    fill('Hasta', '2026-12-30');
    await apply();

    noRequest();
    expect(router.url).toBe('/payins');
    const from = field('Desde');
    expect(from.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(from.getAttribute('aria-describedby')!)?.textContent).toContain(
      'La fecha inicial no puede ser posterior a la final.',
    );
    expect(document.activeElement).toBe(from);
    await expectNoAxeViolations(root);

    fill('Desde', '2026-12-30');
    await apply();
    request();
    expect(from.getAttribute('aria-invalid')).toBeNull();
  });

  it('[F3 3.6] the same error appears when the range comes from the URL', async () => {
    const { catalog, noRequest } = await setup('/payins?from=2026-12-31&to=2026-12-30');
    await catalog();

    noRequest();
    expect(screen.getByText('La fecha inicial no puede ser posterior a la final.')).toBeTruthy();
  });

  it('a late response of the previous filters is discarded', async () => {
    const { catalog, request, fill, apply } = await setup();
    await catalog();
    const late = request();

    fill('Estado', 'SETTLED');
    await apply();
    await request().answer(page({ items: [order({ client_order_id: 'current' })] }));

    expect(late.pending.cancelled).toBe(true);
    expect(screen.getByText('current')).toBeTruthy();
  });

  it.each(['after', 'before'])(
    '[F3 2.7] (adjustment) an unknown position in "%s" goes to the first page, with the filters',
    async (name) => {
      const { catalog, request, router, harness, stable } = await setup('/other');
      await harness.navigateByUrl(`/payins?status=DETECTED&${name}=${LAST}`);
      await catalog();

      await request().reject(name);

      expect(router.url).toBe('/payins?status=DETECTED');
      const first = request();
      expect(first.query).toEqual({ status: 'DETECTED' });
      await first.answer(page());
      // The page that failed is not in the history.
      TestBed.inject(Location).back();
      await vi.waitFor(() => expect(router.url).toBe('/other'));
      await stable();
    },
  );

  it('[F3 8.8] (adjustment) the table scrolls in its own container, reachable with the keyboard', async () => {
    const { catalog, request } = await setup();
    await catalog();
    await request().answer(page());

    const region = screen.getByRole('region', { name: 'Tabla de órdenes' });

    expect(region.tabIndex).toBe(0);
    expect(region.classList).toContain('overflow-x-auto');
    expect(within(region).getByRole('table')).toBeTruthy();
    expect(within(region).queryByRole('list')).toBeNull();
  });

  it('[F3 8.7] has no axe violations', async () => {
    const { catalog, request, root } = await setup();
    await catalog();
    await request().answer(page({ next_after: LAST, previous_before: ID }));

    await expectNoAxeViolations(root);
  });
});
