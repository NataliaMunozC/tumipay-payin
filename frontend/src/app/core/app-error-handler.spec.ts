import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler, mergeApplicationConfig } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { createApplication } from '@angular/platform-browser';
import { Router, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FakeEventSource } from '../../testing/fake-event-source';
import { appConfig } from '../app.config';
import { routes } from '../app.routes';
import { ClientRoute } from '../data-access/api/models/client-route';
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
    const app = await createApplication(
      mergeApplicationConfig(appConfig, { providers: [provideHttpClientTesting()] }),
    );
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

  describe('sending to the BFF', () => {
    const TRACE = '4bf92f3577b34da6a3ce929d0e0e4736';
    const sent = () => TestBed.inject(HttpTestingController).match('/api/client-errors');

    it('[ERR 2.1] sends what it writes to the console', async () => {
      await openPaymentLink();

      handle(new ApiError('INTERNAL_ERROR', TRACE));

      const requests = sent();
      expect(requests).toHaveLength(1);
      expect(requests[0].request.method).toBe('POST');
      expect(requests[0].request.body).toEqual({
        name: 'ApiError',
        code: 'INTERNAL_ERROR',
        trace_id: TRACE,
        route: '/pay/:token',
      });
      expect(record()).toEqual(requests[0].request.body);
    });

    it('[ERR 2.1] sends the number of an Angular error as text', () => {
      handle(Object.assign(new Error('NG0600: …'), { code: -600 }));

      expect(sent()[0].request.body).toMatchObject({ code: '-600', route: 'UNKNOWN' });
    });

    it('[ERR 2.1] sends no trace id when the failed request had none', () => {
      handle(new ApiError('UNKNOWN_ERROR', ''));

      expect(sent()[0].request.body).toMatchObject({ trace_id: null });
    });

    it('[ERR 2.2] sends neither the link token nor data of the payer', async () => {
      await openPaymentLink();

      handle(Object.assign(new Error(LINK, { cause: PAYER }), { code: PAYER.join() }));

      const requests = sent();
      expect(requests).toHaveLength(1);
      const all = JSON.stringify([requests[0].request.urlWithParams, requests[0].request.body]);
      for (const value of [TOKEN, ...PAYER]) {
        expect(all).not.toContain(value);
      }
    });

    it('[ERR 2.3] sends at most 10 errors, and writes all of them to the console', () => {
      for (let i = 0; i < 12; i++) {
        handle(new TypeError('Something failed'));
      }

      expect(sent()).toHaveLength(10);
      expect(written).toHaveBeenCalledTimes(12);
    });

    it.each([0, 400, 403, 500])('[ERR 2.4] a failed sending (%i) is not another error', (status) => {
      handle(new TypeError('Something failed'));

      const [request] = sent();
      if (status === 0) {
        request.error(new ProgressEvent('error'));
      } else {
        request.flush(null, { status, statusText: 'Failed' });
      }

      expect(sent()).toHaveLength(0);
      expect(written).toHaveBeenCalledTimes(1);
    });

    it('[ERR 1.4] the contract has every route of the application', () => {
      const patterns = (list: Routes, parent = ''): string[] =>
        list
          .filter((route) => route.redirectTo === undefined)
          .flatMap((route) => {
            const path = route.path ? `${parent}/${route.path}` : parent;
            return route.children ? patterns(route.children, path) : [path];
          });
      // A `Record` of the generated type: a route missing here does not compile.
      const accepted: Record<ClientRoute, true> = {
        UNKNOWN: true,
        '/login': true,
        '/pay/:token': true,
        '/payins': true,
        '/payins/new': true,
        '/payins/:id': true,
        '/exceptions': true,
        '/balances': true,
      };

      expect(['UNKNOWN', ...patterns(routes)].sort()).toEqual(Object.keys(accepted).sort());
    });
  });
});
