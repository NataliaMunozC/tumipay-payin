import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FakeEventSource } from '../../../testing/fake-event-source';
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
    FakeEventSource.install();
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
    // Also fails when a test leaves a request that it did not expect.
    backend.verify();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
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

  /** Loses the channel: the store requests the view at once, and then every 3 seconds. */
  const loseChannel = () => {
    FakeEventSource.latest.fail();
    wait(0);
  };
  const push = (view: PaymentView) => FakeEventSource.latest.send('payment', view);

  /** Neither a request, nor a channel, nor a timer that would open one. */
  const expectNothingLeft = () => {
    expect(FakeEventSource.open).toEqual([]);
    const opened = FakeEventSource.instances.length;
    wait(60_000);
    backend.expectNone(URL);
    expect(FakeEventSource.instances).toHaveLength(opened);
  };

  it('[8.1] requests immediately and then every 3 seconds', () => {
    expect(store.view()).toBeNull();
    watch();
    respond(payment());
    expect(store.view()).toEqual(payment());
    loseChannel();
    respond(payment());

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

    // Less than the 10 seconds after which it would count as failed.
    wait(9999);
    // Neither sent nor cancelled while the first one is pending.
    backend.expectNone(URL);
    expect(slow.cancelled).toBe(false);

    slow.flush(payment());
    expect(store.view()).toEqual(payment());
    // The skipped polls are not queued, and the channel takes over.
    backend.expectNone(URL);
    loseChannel();
    respond(payment({ version: 3 }));
  });

  it.each(['EXPIRED', 'ON_HOLD', 'SETTLED'] as const)('[8.1] [F2 6.11] keeps polling while %s', (status) => {
    watch();
    respond(payment({ status }));
    loseChannel();
    respond(payment({ status }));

    wait(3000);
    respond(payment({ status, version: 3 }));

    expect(store.view()?.version).toBe(3);
  });

  it('[8.2] [F2 6.10] FAILED from a request stops the polling and the channel', () => {
    watch();
    respond(payment());
    loseChannel();
    respond(payment({ status: 'FAILED', version: 3 }));
    expect(store.view()?.status).toBe('FAILED');

    expectNothingLeft();
  });

  it('[8.3] stops when the store is destroyed', () => {
    watch();
    respond(payment());
    loseChannel();
    const pending = backend.expectOne(URL);

    TestBed.resetTestingModule();

    expect(pending.cancelled).toBe(true);
    expectNothingLeft();
  });

  it.each([
    ['equal', 5],
    ['lower', 4],
  ])('[8.4] ignores a response with an older or repeated version: %s', (_, version) => {
    watch();
    const shown = payment({ status: 'DETECTED', version: 5, confirmations: 3 });
    respond(shown);

    loseChannel();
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
    loseChannel();

    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) wait(3000);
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
    loseChannel();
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
    loseChannel();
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
    expectNothingLeft();
  });

  it('[F2 6.12] watching another link forgets the previous order and closes its channel', () => {
    watch();
    respond(payment({ version: 9 }));
    const previous = FakeEventSource.latest;

    watch('other-token');
    expect(store.view()).toBeNull();
    expect(store.serverClock()).toBeNull();
    expect(previous.closed).toBe(true);
    backend.expectOne('/api/pay/other-token').flush(payment({ version: 1 }));
    expect(store.view()?.version).toBe(1);

    loseChannel();
    backend.expectNone(URL);
    backend.expectOne('/api/pay/other-token').flush(payment({ version: 1 }));
  });

  describe('channel', () => {
    it('[F2 6.1] opens after the first view, and then does not poll', () => {
      watch();
      expect(FakeEventSource.instances).toHaveLength(0);
      loseConnection();
      expect(FakeEventSource.instances).toHaveLength(0);

      wait(3000);
      respond(payment());

      expect(FakeEventSource.latest.url).toBe('/api/pay/demo-token/events');
      wait(30_000);
      backend.expectNone(URL);
    });

    it('[F2 6.2] [F2 6.3] shows newer versions and ignores equal or lower ones', () => {
      watch();
      respond(payment());

      const shown = payment({ status: 'DETECTED', version: 5 });
      push(shown);
      expect(store.view()).toEqual(shown);

      push(payment({ status: 'CONFIRMED', version: 5 }));
      push(payment({ version: 4 }));
      expect(store.view()).toEqual(shown);

      // A reorg goes back to an earlier state, with a higher version.
      push(payment({ version: 6, reorg_detected: true }));
      expect(store.view()?.reorg_detected).toBe(true);
    });

    it('[F2 6.4] failed retries do not restart the polling', () => {
      watch();
      respond(payment());
      loseChannel();
      respond(payment());

      // Second 1: the channel is tried again and fails, between two polls.
      wait(1000);
      expect(FakeEventSource.instances).toHaveLength(2);
      loseChannel();
      backend.expectNone(URL);

      wait(1999);
      backend.expectNone(URL);
      wait(1);
      respond(payment());
    });

    it.each([
      ['a new version', 3],
      ['the same version', 2],
    ])('[F2 6.6] [F2 6.9] its first view stops the polling and clears stale: %s', (_, version) => {
      watch();
      respond(payment());
      loseChannel();
      loseConnection();
      expect(store.stale()).toBe(true);

      wait(1000);
      push(payment({ version }));

      expect(store.stale()).toBe(false);
      expect(store.view()?.version).toBe(version);
      wait(30_000);
      backend.expectNone(URL);
    });

    it('[F2 6.6] a request pending when it returns is cancelled and cannot bring stale back', () => {
      watch();
      respond(payment());
      loseChannel();
      const pending = backend.expectOne(URL);

      wait(1000);
      push(payment({ version: 3 }));

      expect(pending.cancelled).toBe(true);
      wait(20_000);
      expect(store.stale()).toBe(false);
    });

    it('[F2 6.10] FAILED closes it', () => {
      watch();
      respond(payment());

      push(payment({ status: 'FAILED', version: 3 }));

      expect(store.view()?.status).toBe('FAILED');
      expectNothingLeft();
    });

    it('[F2 6.10] an order that is already FAILED never opens it', () => {
      watch();
      respond(payment({ status: 'FAILED' }));

      expect(FakeEventSource.instances).toHaveLength(0);
      expectNothingLeft();
    });

    it('[F2 6.11] SETTLED keeps it, because of a later reorg', () => {
      watch();
      respond(payment({ status: 'SETTLED', version: 6 }));

      push(payment({ status: 'ON_HOLD', hold_reason: 'REVERTED', version: 7 }));

      expect(store.view()?.status).toBe('ON_HOLD');
    });
  });

  it.each([
    ['first request', false],
    ['later request', true],
  ])('[F2 6.15] no answer in 10 seconds is a failure: %s', (_, withView) => {
    watch();
    if (withView) {
      respond(payment());
      loseChannel();
    }
    const pending = backend.expectOne(URL);

    wait(9999);
    expect(store.stale()).toBe(false);
    wait(1);

    expect(pending.cancelled).toBe(true);
    expect(store.stale()).toBe(true);
    expect(store.view()).toEqual(withView ? payment() : null);
    wait(2000);
    respond(payment({ version: 3 }));
    expect(store.stale()).toBe(false);
  });

  describe('refresh', () => {
    const refresh = () => {
      store.refresh();
      wait(0);
    };

    it('[F2 7.3] requests the view once, and can be repeated', () => {
      watch();
      respond(payment());

      refresh();
      respond(payment({ status: 'EXPIRED', version: 3 }));
      expect(store.view()?.status).toBe('EXPIRED');
      wait(30_000);
      backend.expectNone(URL);

      refresh();
      respond(payment({ version: 3 }));
    });

    it('[F2 7.3] [F2 6.9] a failure is tried again, so that stale does not stay forever', () => {
      watch();
      respond(payment());

      refresh();
      loseConnection();
      expect(store.stale()).toBe(true);

      wait(3000);
      respond(payment());
      expect(store.stale()).toBe(false);
      wait(20_000);
      backend.expectNone(URL);
    });

    it('[F2 7.3] adds no request while polling', () => {
      watch();
      respond(payment());
      loseChannel();
      respond(payment());

      refresh();

      backend.expectNone(URL);
      wait(3000);
      respond(payment());
    });

    it('[F2 6.3] a view of the channel replaces a pending refresh', () => {
      watch();
      respond(payment());
      refresh();
      const pending = backend.expectOne(URL);

      push(payment({ status: 'EXPIRED', version: 3 }));

      expect(pending.cancelled).toBe(true);
      expect(store.view()?.status).toBe('EXPIRED');
    });
  });

  it('[F2 7.2] serverClock follows the latest server time, whatever the version', () => {
    expect(store.serverClock()).toBeNull();
    watch();
    wait(500);
    respond(payment({ server_time: '2026-12-29T12:00:00Z' }));
    const first = store.serverClock();
    expect(first).toEqual({
      serverTime: Date.parse('2026-12-29T12:00:00Z'),
      receivedAt: performance.now(),
    });

    // An older view that arrives late does not move the clock back.
    wait(1000);
    push(payment({ version: 1, server_time: '2026-12-29T11:59:00Z' }));
    expect(store.serverClock()).toEqual(first);

    // The device clock changes; the time that passed does not.
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    push(payment({ server_time: '2026-12-29T12:00:01Z' }));
    const second = store.serverClock();
    expect(second?.serverTime).toBe(Date.parse('2026-12-29T12:00:01Z'));
    expect((second?.receivedAt ?? 0) - (first?.receivedAt ?? 0)).toBe(1000);
  });
});
