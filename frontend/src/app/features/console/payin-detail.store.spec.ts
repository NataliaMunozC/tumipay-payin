import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FakeEventSource } from '../../../testing/fake-event-source';
import { errorInterceptor } from '../../core/error.interceptor';
import { PayinDetail } from '../../data-access/api/models/payin-detail';
import { PayinDetailStore } from './payin-detail.store';

const ID = 'some-id';
const URL = `/api/payins/${ID}`;

const detail = (version: number, changes: Partial<PayinDetail> = {}): PayinDetail => ({
  payin_id: ID,
  client_order_id: 'order-1',
  amount: '125500000',
  decimals: 6,
  asset: 'USDC',
  network: 'POLYGON',
  status: 'AWAITING_PAYMENT',
  confirmations: 0,
  required_confirmations: 5,
  created_at: '2026-12-30T12:00:00Z',
  version,
  reference: 'PAY-DEMO000001',
  payment_url: 'http://localhost:4200/pay/demo-token',
  history: [],
  transactions: [],
  ...changes,
});

describe('PayinDetailStore', () => {
  let store: PayinDetailStore;
  let backend: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeEventSource.install();
    TestBed.configureTestingModule({
      providers: [
        PayinDetailStore,
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    store = TestBed.inject(PayinDetailStore);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Also fails when a test leaves a request that it did not expect.
    backend.verify();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const wait = (ms: number) => vi.advanceTimersByTime(ms);
  /** `expectOne` fails unless there is exactly one pending request. */
  const respond = (body: PayinDetail) => backend.expectOne(URL).flush(body);
  const failRequest = () => backend.expectOne(URL).error(new ProgressEvent('error'));
  const notFound = () =>
    backend
      .expectOne(URL)
      .flush(
        { code: 'PAYIN_NOT_FOUND', trace_id: 'bff-trace' },
        { status: 404, statusText: 'Not Found' },
      );
  const announce = (version: number) => FakeEventSource.latest.send('change', { version });
  const shown = () => store.detail()?.version;

  /** Shows that version, with the channel open and up to date. */
  const open = (version = 2) => {
    store.watch(ID);
    respond(detail(version));
    announce(version);
  };

  /** Neither a request, nor a channel, nor a timer that would open one. */
  const expectNothingLeft = () => {
    expect(FakeEventSource.open).toEqual([]);
    const opened = FakeEventSource.instances.length;
    wait(60_000);
    backend.expectNone(URL);
    expect(FakeEventSource.instances).toHaveLength(opened);
  };

  it('[F3 6.1] [F3 6.2] a higher version asks for the detail again', () => {
    open(2);

    announce(3);
    respond(detail(3, { status: 'DETECTED' }));

    expect(store.detail()?.status).toBe('DETECTED');
    wait(10_000);
  });

  it('[F3 6.3] an equal or lower version asks for nothing', () => {
    open(3);

    announce(3);
    announce(2);

    backend.expectNone(URL);
    expect(shown()).toBe(3);
  });

  it.each([2, 3])('[F3 6.3] discards a response with the version %i while showing 3', (version) => {
    open(3);
    const before = store.detail();
    FakeEventSource.latest.fail();

    respond(detail(version, { client_order_id: 'other' }));

    expect(store.detail()).toBe(before);
  });

  it('[F3 6.2] a change that arrives while a request is pending is not lost', () => {
    open(2);
    announce(3);
    const first = backend.expectOne(URL);

    announce(4);
    if (!first.cancelled) {
      first.flush(detail(3));
    }
    respond(detail(4));

    expect(shown()).toBe(4);
  });

  it('[F3 6.3] a late message does not stop the request of a newer version', () => {
    open(2);
    announce(4);

    announce(3);
    announce(4);
    respond(detail(4));

    expect(shown()).toBe(4);
  });

  it('[F3 6.4] while the channel is down asks every 3 seconds, until it returns', () => {
    open(2);

    FakeEventSource.latest.fail();
    respond(detail(2));
    // The retries that fail meanwhile do not change the rhythm.
    for (let version = 3; version < 6; version++) {
      wait(2999);
      backend.expectNone(URL);
      if (FakeEventSource.open.length > 0) {
        FakeEventSource.latest.fail();
      }
      wait(1);
      respond(detail(version));
      expect(shown()).toBe(version);
    }

    while (FakeEventSource.open.length === 0) {
      wait(1000);
      backend.match(URL).forEach((request) => request.flush(detail(5)));
    }
    announce(5);
    wait(30_000);
    backend.expectNone(URL);
  });

  it('[F3 6.4] a channel that returns with a newer version asks for it at once', () => {
    open(2);
    FakeEventSource.latest.fail();
    failRequest();
    wait(1000);

    announce(3);
    respond(detail(3));

    expect(shown()).toBe(3);
    wait(10_000);
  });

  it('[F3 6.2] if the request after a change fails, asks until one succeeds', () => {
    open(2);
    announce(3);

    failRequest();
    wait(3000);
    failRequest();
    expect(shown()).toBe(2);
    wait(3000);
    respond(detail(3));

    expect(shown()).toBe(3);
    wait(10_000);
  });

  it('[F3 6.4] if the first request fails, asks until one succeeds and then opens the channel', () => {
    store.watch(ID);
    failRequest();
    expect(FakeEventSource.instances).toEqual([]);

    wait(3000);
    respond(detail(2));

    expect(shown()).toBe(2);
    expect(FakeEventSource.open).toHaveLength(1);
  });

  it('[F3 6.4] a request without an answer does not block the next ones', () => {
    open(2);
    announce(3);
    const stuck = backend.expectOne(URL);

    wait(12_000);

    expect(stuck.cancelled).toBe(true);
    respond(detail(3));
    expect(shown()).toBe(3);
  });

  it('[F3 4.7] a 404 in the first request opens no channel and asks no more', () => {
    store.watch(ID);
    notFound();

    expect(store.notFound()).toBe(true);
    expectNothingLeft();
  });

  it('[F3 4.7] a 404 after a change closes the channel and stops the requests', () => {
    open(2);
    announce(3);
    notFound();

    expect(store.notFound()).toBe(true);
    expect(store.detail()).toBeNull();
    expectNothingLeft();
  });

  it('[F3 8.1] [F3 8.3] is loading, then failed, and the retry asks at once', () => {
    store.watch(ID);
    expect(store.state()).toEqual({ data: null, loading: true, failed: false });
    failRequest();
    expect(store.state()).toEqual({ data: null, loading: false, failed: true });

    wait(1000);
    store.retry();
    expect(store.state()).toEqual({ data: null, loading: true, failed: true });
    failRequest();
    // The retry restarts the wait, so there is only one series of requests.
    wait(2999);
    backend.expectNone(URL);
    wait(1);
    respond(detail(2));

    expect(store.state()).toEqual({ data: detail(2), loading: false, failed: false });
  });

  it('[F3 8.4] is outdated while its requests fail, until the next success', () => {
    open(2);
    FakeEventSource.latest.fail();
    expect(store.state().failed).toBe(false);

    failRequest();
    expect(store.state()).toEqual({ data: detail(2), loading: false, failed: true });
    wait(3000);
    // The same version also confirms that the data are current.
    backend.match(URL).forEach((request) => request.flush(detail(2)));

    expect(store.state().failed).toBe(false);
  });

  it('[F3 8.4] a channel that returns with the version shown removes the warning, without a request', () => {
    open(2);
    FakeEventSource.latest.fail();
    failRequest();
    expect(store.state().failed).toBe(true);
    wait(1000);

    announce(2);

    expect(store.state().failed).toBe(false);
    wait(10_000);
    backend.expectNone(URL);
  });

  it('[F3 8.4] a channel that returns with a newer version keeps the warning until it is shown', () => {
    open(2);
    FakeEventSource.latest.fail();
    failRequest();
    wait(1000);

    announce(3);
    expect(store.state().failed).toBe(true);
    respond(detail(3));

    expect(store.state().failed).toBe(false);
  });

  it('[F3 4.7] an order that does not exist is neither loading nor failed', () => {
    store.watch(ID);
    failRequest();
    wait(3000);
    notFound();

    expect(store.state()).toEqual({ data: null, loading: false, failed: false });
  });

  it('[F3 6.6] leaving the page closes the channel', () => {
    open(2);

    TestBed.resetTestingModule();

    expectNothingLeft();
  });

  it('[F3 6.6] leaving the page while the channel is down stops the requests', () => {
    open(2);
    FakeEventSource.latest.fail();
    respond(detail(2));

    TestBed.resetTestingModule();

    expectNothingLeft();
  });

  it('[F3 6.6] opening another order closes the channel of the previous one', () => {
    open(9);
    const previous = FakeEventSource.latest;

    store.watch('other-id');
    expect(previous.closed).toBe(true);
    expect(store.detail()).toBeNull();
    backend.expectOne('/api/payins/other-id').flush(detail(1, { payin_id: 'other-id' }));

    // The versions of one order are not compared with those of another.
    expect(shown()).toBe(1);
    expect(FakeEventSource.open.map(({ url }) => url)).toEqual(['/api/payins/other-id/events']);
  });
});
