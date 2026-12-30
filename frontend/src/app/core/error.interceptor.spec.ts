import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ApiError } from './api-error';
import { errorInterceptor } from './error.interceptor';
import { traceInterceptor } from './trace.interceptor';

describe('errorInterceptor', () => {
  const navigate = vi.fn();
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    navigate.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([traceInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  /** Sends a request and returns it, with a reader of the error that the caller receives. */
  function send() {
    let failure: unknown;
    http.get('/api/pay/secret-token').subscribe({ error: (error: unknown) => (failure = error) });
    const request = backend.expectOne('/api/pay/secret-token');
    const traceId = request.request.headers.get('traceparent')?.split('-')[1];
    const error = () => {
      expect(failure).toBeInstanceOf(ApiError);
      return failure as ApiError;
    };
    return { request, traceId, error };
  }

  it('maps the BFF error to ApiError', () => {
    const { request, error } = send();
    const fieldErrors = [{ field: 'payer.email', code: 'INVALID_FORMAT' }];

    request.flush(
      { code: 'VALIDATION_ERROR', trace_id: 'bff-trace', field_errors: fieldErrors },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(error().code).toBe('VALIDATION_ERROR');
    expect(error().traceId).toBe('bff-trace');
    expect(error().fieldErrors).toEqual(fieldErrors);
    expect(error().message).not.toContain('secret-token');
    expect(navigate).not.toHaveBeenCalled();
  });

  // The generated client reads login and logout as text, so their error body is not parsed.
  it('maps the BFF error of a request that reads text', () => {
    let failure: unknown;
    http
      .delete('/api/session', { responseType: 'text' })
      .subscribe({ error: (error: unknown) => (failure = error) });

    backend
      .expectOne('/api/session')
      .flush('{"code":"CSRF_INVALID","trace_id":"bff-trace"}', {
        status: 403,
        statusText: 'Forbidden',
      });

    expect((failure as ApiError).code).toBe('CSRF_INVALID');
    expect((failure as ApiError).traceId).toBe('bff-trace');
  });

  it('maps a network failure to a generic code with the trace id that was sent', () => {
    const { request, traceId, error } = send();

    request.error(new ProgressEvent('error'));

    expect(error().code).toBe('UNKNOWN_ERROR');
    expect(error().traceId).toBe(traceId);
    expect(error().fieldErrors).toEqual([]);
    expect(error().message).not.toContain('secret-token');
  });

  it('maps an error response without the BFF format to a generic code', () => {
    const { request, traceId, error } = send();

    request.flush('<html>Bad gateway</html>', { status: 502, statusText: 'Bad Gateway' });

    expect(error().code).toBe('UNKNOWN_ERROR');
    expect(error().traceId).toBe(traceId);
    expect(error().fieldErrors).toEqual([]);
  });

  it('[1.4] a 401 opens the login page', () => {
    const { request, error } = send();

    request.flush(
      { code: 'UNAUTHENTICATED', trace_id: 'bff-trace' },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/login']);
    expect(error().code).toBe('UNAUTHENTICATED');
  });
});
