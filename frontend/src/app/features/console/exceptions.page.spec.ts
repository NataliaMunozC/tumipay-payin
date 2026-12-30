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
import { HoldReason } from '../../data-access/api/models/hold-reason';
import { PayinPage } from '../../data-access/api/models/payin-page';
import { PayinSummary } from '../../data-access/api/models/payin-summary';
import { ExceptionsPage } from './exceptions.page';

const id = (last: number) => `01890a5d-ac96-774b-bcce-b3020000000${last}`;

const order = (number: number, reason: HoldReason): PayinSummary => ({
  payin_id: id(number),
  client_order_id: `order-${number}`,
  amount: '1250500000',
  decimals: 6,
  asset: 'USDC',
  network: 'POLYGON',
  status: 'ON_HOLD',
  hold_reason: reason,
  confirmations: 5,
  required_confirmations: 5,
  created_at: '2026-12-30T17:05:00Z',
});
const page = (changes: Partial<PayinPage> = {}): PayinPage => ({
  items: [order(1, 'UNDERPAID')],
  next_after: null,
  previous_before: null,
  server_time: '2026-12-30T18:00:00Z',
  ...changes,
});

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Stub {}

describe('ExceptionsPage', () => {
  async function setup(url = '/exceptions') {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'exceptions', component: ExceptionsPage },
          { path: 'other', component: Stub },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    const backend = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const stable = () => harness.fixture.whenStable();
    /** The only pending request, with the query that it sends. */
    const request = () => {
      const pending = backend.expectOne(({ url }) => url === '/api/payins');
      const { params } = pending.request;
      const query = Object.fromEntries(params.keys().map((key) => [key, params.get(key)]));
      const answer = async (body: PayinPage) => {
        pending.flush(body);
        await stable();
      };
      return { query, answer, pending };
    };
    const root: HTMLElement = harness.fixture.nativeElement;
    return { harness, router, stable, request, root };
  }

  it('[F3 5.1] shows each order with its reason and the link to its detail', async () => {
    const { request } = await setup();
    await request().answer(
      page({
        items: [
          order(1, 'UNDERPAID'),
          order(2, 'OVERPAID'),
          order(3, 'LATE'),
          order(4, 'REVERTED'),
        ],
      }),
    );

    const column = screen
      .getAllByRole('columnheader')
      .findIndex((header) => header.textContent?.trim() === 'Motivo');
    const rows = screen.getAllByRole('row').slice(1);
    expect(
      rows.map((row) => [
        within(row).getByRole('link').getAttribute('href'),
        within(row).getAllByRole('cell')[column].textContent?.trim(),
      ]),
    ).toEqual([
      [`/payins/${id(1)}`, 'Pago insuficiente'],
      [`/payins/${id(2)}`, 'Pago en exceso'],
      [`/payins/${id(3)}`, 'Pago tardío'],
      [`/payins/${id(4)}`, 'Pago revertido'],
    ]);
  });

  it('[F3 5.1] asks only for the orders under review, whatever the URL says', async () => {
    const { request } = await setup('/exceptions?status=SETTLED&asset=USDT&q=x&from=2026-12-30');

    expect(request().query).toEqual({ status: 'ON_HOLD' });
  });

  it('[F3 5.2] moves through the pages that exist, with the page in the URL', async () => {
    const { request, router, stable } = await setup();
    await request().answer(page({ next_after: id(1) }));
    expect(screen.queryByRole('link', { name: 'Anterior' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Siguiente' }));
    await stable();
    expect(router.url).toBe(`/exceptions?after=${id(1)}`);
    const second = request();
    expect(second.query).toEqual({ status: 'ON_HOLD', after: id(1) });
    await second.answer(page({ items: [order(2, 'LATE')], previous_before: id(2) }));
    expect(screen.queryByRole('link', { name: 'Siguiente' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Anterior' }));
    await stable();
    expect(request().query).toEqual({ status: 'ON_HOLD', before: id(2) });
  });

  it('[F3 5.2] "Actualizar" asks for the same page again', async () => {
    const { request, stable } = await setup(`/exceptions?after=${id(9)}`);
    await request().answer(page());

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    await stable();

    const second = request();
    expect(second.query).toEqual({ status: 'ON_HOLD', after: id(9) });
    await second.answer(page({ items: [order(2, 'LATE')] }));
    expect(screen.getByText('order-2')).toBeTruthy();
    expect(screen.queryByText('order-1')).toBeNull();
  });

  it('[F3 5.2] a late response of the previous page does not replace the current one', async () => {
    const { harness, request, stable } = await setup();
    const late = request();

    await harness.navigateByUrl(`/exceptions?after=${id(1)}`);
    await stable();

    expect(late.pending.cancelled).toBe(true);
    await request().answer(page({ items: [order(2, 'LATE')] }));
    expect(screen.getByText('order-2')).toBeTruthy();
  });

  it.each(['after', 'before'])(
    '[F3 5.2] an unknown position in "%s" goes to the first page',
    async (name) => {
      const { harness, request, router } = await setup('/other');
      await harness.navigateByUrl(`/exceptions?${name}=${id(9)}`);

      request().pending.flush(
        {
          code: 'VALIDATION_ERROR',
          trace_id: 'bff-trace',
          field_errors: [{ field: name, code: 'UNSUPPORTED_VALUE' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await vi.waitFor(() => expect(router.url).toBe('/exceptions'));
      await harness.fixture.whenStable();

      const first = request();
      expect(first.query).toEqual({ status: 'ON_HOLD' });
      await first.answer(page());
      // The page that failed is not in the history.
      TestBed.inject(Location).back();
      await vi.waitFor(() => expect(router.url).toBe('/other'));
    },
  );

  it('[F3 8.7] has no axe violations', async () => {
    const { request, root } = await setup();
    await request().answer(page({ next_after: id(1), previous_before: id(1) }));

    await expectNoAxeViolations(root);
  });
});
