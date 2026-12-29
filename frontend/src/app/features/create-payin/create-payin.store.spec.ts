import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { errorInterceptor } from '../../core/error.interceptor';
import { CreatePayinRequest } from '../../data-access/api/models/create-payin-request';
import { CreatePayinStore } from './create-payin.store';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const CREATED = {
  payin_id: 'payin-1',
  payment_url: 'http://localhost:4200/pay/demo-token',
  status: 'CREATED',
};

/** A new object on every call, as the form emits it. */
const order = (changes: Partial<CreatePayinRequest> = {}): CreatePayinRequest => ({
  amount: '125500000',
  asset: 'USDC',
  network: 'ethereum',
  client_order_id: 'order-1',
  country_code: 'CO',
  payer: {
    document_type: 'CC',
    document_number: '0000000000',
    name: 'Persona Demo',
    email: 'demo@example.com',
  },
  ...changes,
});

describe('CreatePayinStore', () => {
  let store: CreatePayinStore;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        CreatePayinStore,
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    store = TestBed.inject(CreatePayinStore);
    backend = TestBed.inject(HttpTestingController);
  });

  // Also fails when a test leaves a request that it did not expect.
  afterEach(() => backend.verify());

  /** `expectOne` fails unless there is exactly one pending request. */
  const pendingRequest = () => backend.expectOne({ method: 'POST', url: '/api/payins' });

  const loseConnection = () => {
    const request = pendingRequest();
    request.error(new ProgressEvent('error'));
    return keyOf(request);
  };

  const create = () => {
    const request = pendingRequest();
    request.flush(CREATED, { status: 201, statusText: 'Created' });
    return keyOf(request);
  };

  const keyOf = ({ request }: ReturnType<typeof pendingRequest>) =>
    request.headers.get('Idempotency-Key');

  it('sends the order with a UUIDv4 key and exposes the created order', () => {
    expect(store.state()).toEqual({ kind: 'idle' });

    store.submit(order());

    expect(store.state()).toEqual({ kind: 'submitting' });
    const request = pendingRequest();
    expect(request.request.body).toEqual(order());
    expect(keyOf(request)).toMatch(UUID_V4);

    request.flush(CREATED, { status: 201, statusText: 'Created' });
    expect(store.state()).toEqual({
      kind: 'created',
      payinId: CREATED.payin_id,
      paymentUrl: CREATED.payment_url,
    });
  });

  it('[5.9] ignores submissions while one is in progress', () => {
    store.submit(order());
    store.submit(order());
    store.submit(order({ amount: '1' }));

    const request = pendingRequest();
    expect(request.request.body).toEqual(order());
    request.flush(CREATED, { status: 201, statusText: 'Created' });

    // Ignored, not queued: nothing is sent when the first one ends.
    backend.expectNone('/api/payins');
    expect(store.state().kind).toBe('created');
  });

  it('[5.10] an ignored submission does not change the key of the retry', () => {
    store.submit(order());
    store.submit(order({ amount: '1' }));
    const firstKey = loseConnection();

    store.submit(order());

    expect(create()).toBe(firstKey);
  });

  it('[5.10] a retry with the same data reuses the key', () => {
    store.submit(order());
    const firstKey = loseConnection();
    expect(firstKey).toMatch(UUID_V4);

    store.submit(order());
    expect(loseConnection()).toBe(firstKey);

    store.submit(order());
    expect(create()).toBe(firstKey);
  });

  it.each([
    ['a field', order({ amount: '125500001' })],
    ['a payer field', order({ payer: { ...order().payer, name: 'Otra Persona' } })],
  ])('[5.11] changed data after a failure uses a new key: %s', (_, changed) => {
    store.submit(order());
    const firstKey = loseConnection();

    store.submit(changed);
    const secondKey = create();

    expect(secondKey).toMatch(UUID_V4);
    expect(secondKey).not.toBe(firstKey);
  });

  it('[10.3] a failed creation can be retried successfully', () => {
    store.submit(order());
    pendingRequest().flush(
      { code: 'INTERNAL_ERROR', trace_id: 'bff-trace' },
      { status: 500, statusText: 'Internal Server Error' },
    );
    expect(store.state()).toMatchObject({
      kind: 'failed',
      error: { code: 'INTERNAL_ERROR', traceId: 'bff-trace' },
    });

    store.submit(order());
    expect(store.state()).toEqual({ kind: 'submitting' });
    create();

    expect(store.state().kind).toBe('created');
  });

  it('starts a new intent after an order was created', () => {
    store.submit(order());
    const firstKey = create();

    store.submit(order());
    const secondKey = create();

    expect(secondKey).toMatch(UUID_V4);
    expect(secondKey).not.toBe(firstKey);
  });
});
