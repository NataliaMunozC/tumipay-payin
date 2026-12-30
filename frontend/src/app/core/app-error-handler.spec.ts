import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { createApplication } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FakeEventSource } from '../../testing/fake-event-source';
import { appConfig } from '../app.config';
import { ApiError } from './api-error';

const TOKEN = 'secret-link-token';
const LINK = `http://localhost:4200/pay/${TOKEN}`;
const PAYER = ['Zulema Privada', '987654321012', 'zulema.privada@example.com'];

describe('AppErrorHandler', () => {
  const written = vi.fn<(method: string, ...values: unknown[]) => void>();

  beforeEach(() => {
    written.mockReset();
    FakeEventSource.install();
    // Whatever the method, it would reach the console.
    for (const method of ['debug', 'log', 'info', 'warn', 'error', 'trace', 'dir'] as const) {
      vi.spyOn(console, method).mockImplementation((...values: unknown[]) =>
        written(method, ...values),
      );
    }
    // The real configuration, so that a missing provider fails here.
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const handle = (error: unknown) => TestBed.inject(ErrorHandler).handleError(error);

  /** The only thing written, which must be one text with JSON. */
  function record(): unknown {
    expect(written.mock.calls).toEqual([['error', expect.any(String)]]);
    return JSON.parse(written.mock.calls[0]?.[1] as string);
  }

  async function openPaymentLink() {
    await RouterTestingHarness.create(`/pay/${TOKEN}`);
    expect(TestBed.inject(Router).url).toBe(`/pay/${TOKEN}`);
  }

  it('[10.6] records name, code, trace id and route pattern of an ApiError', async () => {
    await openPaymentLink();

    handle(new ApiError('INTERNAL_ERROR', 'bff-trace'));

    expect(record()).toEqual({
      name: 'ApiError',
      code: 'INTERNAL_ERROR',
      trace_id: 'bff-trace',
      route: '/pay/:token',
    });
  });

  it('[10.6] records an Error without code or trace id, before any route is open', () => {
    handle(new TypeError('Something failed'));

    expect(record()).toEqual({ name: 'TypeError', code: null, trace_id: null, route: 'UNKNOWN' });
  });

  it('[10.6] keeps the number of an Angular error, which stands for its message', () => {
    handle(Object.assign(new Error('NG0600: …'), { code: 600 }));

    expect(record()).toMatchObject({ name: 'Error', code: 600 });
  });

  it.each([
    ['an error thrown outside Angular', 'error', 'error'],
    ['a rejected promise', 'unhandledrejection', 'reason'],
  ])('[10.6] receives %s', async (_, type, property) => {
    // Not `TestBed`, which throws each error again after the handler and would record it twice.
    const app = await createApplication(appConfig);
    const event = Object.assign(new Event(type, { cancelable: true }), {
      [property]: new RangeError(LINK),
    });

    window.dispatchEvent(event);
    app.destroy();

    expect(record()).toMatchObject({ name: 'RangeError' });
    // Otherwise the browser also writes the error by itself, with its message.
    expect(event.defaultPrevented).toBe(true);
  });

  it('[6.5] on /pay/:token, the payment URL in a message is not recorded', async () => {
    await openPaymentLink();

    handle(new Error(`Failed to load ${LINK}`, { cause: new Error(LINK) }));

    expect(record()).toMatchObject({ route: '/pay/:token' });
    expect(JSON.stringify(written.mock.calls)).not.toContain(TOKEN);
  });

  it.each<[string, unknown]>([
    ['its message and cause', new Error(PAYER.join(), { cause: { payer: PAYER } })],
    ['its code', Object.assign(new Error('Invalid'), { code: PAYER.join() })],
    ['a thrown object', { name: PAYER[0], code: PAYER[1], email: PAYER[2] }],
    ['a thrown text', PAYER.join()],
  ])('[10.7] payer data in %s is not recorded', (_, error) => {
    handle(error);

    expect(record()).toMatchObject({ code: null });
    for (const value of PAYER) {
      expect(JSON.stringify(written.mock.calls)).not.toContain(value);
    }
  });

  it.each([null, undefined])('records %s, which can be thrown too', (error) => {
    handle(error);

    expect(record()).toMatchObject({ name: 'UnknownError' });
  });
});
