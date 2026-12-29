import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { errorInterceptor } from './error.interceptor';
import { SessionService } from './session.service';

const UNAUTHENTICATED = { code: 'UNAUTHENTICATED', trace_id: 'bff-trace' };
const MERCHANT = { merchant_name: 'Comercio Demo' };

describe('SessionService', () => {
  let session: SessionService;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login', children: [] }]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    session = TestBed.inject(SessionService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    backend.verify();
    vi.restoreAllMocks();
  });

  const expectRequest = (method: string) =>
    backend.expectOne({ method, url: '/api/session' });

  const noSession = () =>
    expectRequest('GET').flush(UNAUTHENTICATED, { status: 401, statusText: 'Unauthorized' });

  function logIn() {
    session.login().subscribe();
    noSession();
    expectRequest('POST').flush(null, { status: 204, statusText: 'No Content' });
    expectRequest('GET').flush(MERCHANT);
  }

  it('[1.1] login reads the session first to get the XSRF cookie, and continues when that read returns 401', () => {
    session.login().subscribe();

    backend.expectNone({ method: 'POST', url: '/api/session' });
    noSession();

    expectRequest('POST');
  });

  it('[1.1] login stops when the first read fails for another reason', () => {
    const error = vi.fn();
    session.login().subscribe({ error });

    expectRequest('GET').error(new ProgressEvent('error'));

    expect(error).toHaveBeenCalledOnce();
  });

  it('[1.1] login reads the session again, which loads the merchant and guarantees a valid XSRF cookie', () => {
    session.login().subscribe();
    noSession();
    expectRequest('POST').flush(null, { status: 204, statusText: 'No Content' });
    expect(session.merchant()).toBeNull();

    expectRequest('GET').flush(MERCHANT);

    expect(session.merchant()).toEqual(MERCHANT);
  });

  it('[1.6] logout calls the BFF and clears the merchant', () => {
    logIn();

    session.logout().subscribe();
    expectRequest('DELETE').flush(null, { status: 204, statusText: 'No Content' });

    expect(session.merchant()).toBeNull();
  });

  it('[1.6] logout of a session that already ended also clears the merchant', () => {
    logIn();
    const done = vi.fn();

    session.logout().subscribe(done);
    expectRequest('DELETE').flush(UNAUTHENTICATED, { status: 401, statusText: 'Unauthorized' });

    expect(done).toHaveBeenCalledOnce();
    expect(session.merchant()).toBeNull();
  });

  it('[1.7] login and logout write nothing to localStorage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    logIn();
    session.logout().subscribe();
    expectRequest('DELETE').flush(null, { status: 204, statusText: 'No Content' });

    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });
});
