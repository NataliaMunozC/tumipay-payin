import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { errorInterceptor } from '../../core/error.interceptor';
import { PaymentView } from '../../data-access/api/models/payment-view';
import { PaymentStore } from './payment.store';

const URL = '/api/pay/demo-token';

const payment = (changes: Partial<PaymentView> = {}): PaymentView => ({
  reference: 'PAY-DEMO000001',
  status: 'AWAITING_PAYMENT',
  version: 2,
  amount: '125500000',
  asset: 'USDC',
  decimals: 6,
  network: 'ETHEREUM',
  confirmations: 0,
  required_confirmations: 12,
  server_time: '2026-12-29T12:00:00Z',
  reorg_detected: false,
  ...changes,
});

describe('PaymentStore', () => {
  let store: PaymentStore;
  let backend: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        PaymentStore,
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    store = TestBed.inject(PaymentStore);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    // Also fails when a test leaves a request that it did not expect.
    backend.verify();
  });

  /** `expectOne` fails unless there is exactly one pending request. */
  const respond = (view: PaymentView) => backend.expectOne(URL).flush(view);
  const loseConnection = () => backend.expectOne(URL).error(new ProgressEvent('error'));
  const wait = (ms: number) => vi.advanceTimersByTime(ms);

  /** Starts watching and lets the immediate request leave. */
  const watch = (token = 'demo-token') => {
    store.watch(token);
    wait(0);
  };

  it('[8.1] requests immediately and then every 3 seconds', () => {
    expect(store.view()).toBeNull();
    watch();
    respond(payment());
    expect(store.view()).toEqual(payment());

    for (let version = 3; version < 6; version++) {
      wait(2999);
      backend.expectNone(URL);
      wait(1);
      respond(payment({ version }));
      expect(store.view()?.version).toBe(version);
    }
  });

  it('[8.1] slow responses never overlap', () => {
    watch();
    const slow = backend.expectOne(URL);

    wait(10_000);
    // Neither sent nor cancelled while the first one is pending.
    backend.expectNone(URL);
    expect(slow.cancelled).toBe(false);

    slow.flush(payment());
    expect(store.view()).toEqual(payment());
    // The skipped polls are not queued: the next one leaves at its usual time, second 12.
    backend.expectNone(URL);
    wait(2000);
    respond(payment({ version: 3 }));
  });

  it.each(['EXPIRED', 'ON_HOLD'] as const)('[8.1] keeps polling while %s', (status) => {
    watch();
    respond(payment({ status }));

    wait(3000);
    respond(payment({ status, version: 3 }));

    expect(store.view()?.version).toBe(3);
  });

  it.each(['SETTLED', 'FAILED'] as const)('[8.2] stops at %s', (status) => {
    watch();
    respond(payment());
    wait(3000);
    respond(payment({ status, version: 3 }));
    expect(store.view()?.status).toBe(status);

    wait(60_000);

    backend.expectNone(URL);
  });

  it('[8.3] stops when the store is destroyed', () => {
    watch();
    respond(payment());
    wait(3000);
    const pending = backend.expectOne(URL);

    TestBed.resetTestingModule();

    expect(pending.cancelled).toBe(true);
    wait(60_000);
    backend.expectNone(URL);
  });

  it.each([
    ['equal', 5],
    ['lower', 4],
  ])('[8.4] ignores a response with an older or repeated version: %s', (_, version) => {
    watch();
    const shown = payment({ status: 'DETECTED', version: 5, confirmations: 3 });
    respond(shown);

    wait(3000);
    respond(payment({ version }));
    expect(store.view()).toEqual(shown);

    wait(3000);
    respond(payment({ status: 'CONFIRMED', version: 6 }));
    expect(store.view()?.status).toBe('CONFIRMED');
  });

  it('[8.5] a failure keeps the view, sets stale and keeps polling', () => {
    watch();
    respond(payment());
    expect(store.stale()).toBe(false);

    for (let attempt = 0; attempt < 2; attempt++) {
      wait(3000);
      loseConnection();
      expect(store.view()).toEqual(payment());
      expect(store.stale()).toBe(true);
      expect(store.notFound()).toBe(false);
    }

    wait(3000);
    respond(payment({ version: 3 }));
    expect(store.view()?.version).toBe(3);
  });

  it('[8.5] an error of the BFF is a failure, not an unknown link', () => {
    watch();
    respond(payment());
    wait(3000);
    backend
      .expectOne(URL)
      .flush(
        { code: 'INTERNAL_ERROR', trace_id: 'bff-trace' },
        { status: 500, statusText: 'Internal Server Error' },
      );

    expect(store.view()).toEqual(payment());
    expect(store.stale()).toBe(true);
    expect(store.notFound()).toBe(false);

    wait(3000);
    respond(payment({ version: 3 }));
    expect(store.stale()).toBe(false);
  });

  it('[8.5] a failed first request sets stale and keeps polling', () => {
    watch();
    loseConnection();
    expect(store.view()).toBeNull();
    expect(store.stale()).toBe(true);

    wait(3000);
    respond(payment());

    expect(store.view()).toEqual(payment());
    expect(store.stale()).toBe(false);
  });

  it.each([
    ['a new version', 3],
    ['the same version', 2],
  ])('[8.6] the next success clears stale: %s', (_, version) => {
    watch();
    respond(payment());
    wait(3000);
    loseConnection();
    expect(store.stale()).toBe(true);

    wait(3000);
    respond(payment({ version }));

    expect(store.stale()).toBe(false);
  });

  it('[6.3] a 404 sets notFound and stops', () => {
    watch();
    backend
      .expectOne(URL)
      .flush(
        { code: 'PAYIN_NOT_FOUND', trace_id: 'bff-trace' },
        { status: 404, statusText: 'Not Found' },
      );

    expect(store.notFound()).toBe(true);
    expect(store.stale()).toBe(false);
    wait(60_000);
    backend.expectNone(URL);
  });

  it('watching another link forgets the previous order', () => {
    watch();
    respond(payment({ version: 9 }));

    watch('other-token');
    expect(store.view()).toBeNull();
    backend.expectOne('/api/pay/other-token').flush(payment({ version: 1 }));
    expect(store.view()?.version).toBe(1);

    wait(3000);
    backend.expectNone(URL);
    backend.expectOne('/api/pay/other-token').flush(payment({ version: 1 }));
  });
});
