import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { sessionGuard } from './session.guard';
import { SessionService } from './session.service';

@Component({ template: '' })
class Page {}

describe('sessionGuard', () => {
  let router: Router;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: Page },
          { path: 'private', component: Page, canActivate: [sessionGuard] },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    router = TestBed.inject(Router);
    backend = TestBed.inject(HttpTestingController);
  });

  async function open(url: string) {
    const navigation = router.navigateByUrl(url);
    await vi.waitFor(() => expect(router.getCurrentNavigation()).not.toBeNull());
    return { navigation };
  }

  const sessionRead = () => vi.waitFor(() => backend.expectOne('/api/session'));

  it('[1.3] redirects to /login without a session', async () => {
    const { navigation } = await open('/private');

    (await sessionRead()).flush(
      { code: 'UNAUTHENTICATED', trace_id: 'bff-trace' },
      { status: 401, statusText: 'Unauthorized' },
    );
    await navigation;

    expect(router.url).toBe('/login');
  });

  it('after a reload, restores the merchant from the BFF and lets them in', async () => {
    const { navigation } = await open('/private');

    (await sessionRead()).flush({ merchant_name: 'Comercio Demo' });
    await navigation;

    expect(router.url).toBe('/private');
    expect(TestBed.inject(SessionService).merchant()).toEqual({ merchant_name: 'Comercio Demo' });
  });
});
