import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fireEvent, screen, within } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { routes } from '../../app.routes';
import { errorInterceptor } from '../../core/error.interceptor';
import { ConsoleLayout } from './console.layout';

@Component({
  template: '<h1>Órdenes</h1>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ListPage {}

@Component({
  template: '<h1>Nueva</h1>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FormPage {}

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class LoginStub {}

const http = [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting()];

describe('ConsoleLayout', () => {
  async function setup(url = '/payins') {
    TestBed.configureTestingModule({
      providers: [
        ...http,
        provideRouter([
          { path: 'login', component: LoginStub },
          {
            path: '',
            component: ConsoleLayout,
            children: [
              { path: 'payins', component: ListPage },
              { path: 'payins/new', component: FormPage },
            ],
          },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    const backend = TestBed.inject(HttpTestingController);
    const logout = () => screen.getByRole('button', { name: 'Cerrar sesión' });
    const expectLogout = () => backend.expectOne({ method: 'DELETE', url: '/api/session' });
    return { harness, logout, expectLogout, router: TestBed.inject(Router) };
  }

  const link = (name: string) => within(screen.getByRole('navigation')).getByRole('link', { name });

  it('[F3 7.3] links to its screens and marks the current one', async () => {
    const { harness } = await setup();
    expect(link('Órdenes').getAttribute('href')).toBe('/payins');
    expect(link('Nueva orden').getAttribute('href')).toBe('/payins/new');
    expect(link('Órdenes').getAttribute('aria-current')).toBe('page');
    expect(link('Nueva orden').getAttribute('aria-current')).toBeNull();

    await harness.navigateByUrl('/payins/new');
    expect(link('Órdenes').getAttribute('aria-current')).toBeNull();
    expect(link('Nueva orden').getAttribute('aria-current')).toBe('page');

    await harness.navigateByUrl('/payins?status=SETTLED');
    expect(link('Órdenes').getAttribute('aria-current')).toBe('page');
  });

  it('[F3 7.4] going to another screen moves the focus to its heading', async () => {
    const { harness } = await setup();
    // The first page of the visit keeps the focus where the browser puts it.
    expect(document.activeElement).toBe(document.body);

    await harness.navigateByUrl('/payins/new');

    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Nueva' })),
    );
  });

  it('[F3 7.4] coming from the login also moves the focus to the heading', async () => {
    const { harness } = await setup('/login');

    await harness.navigateByUrl('/payins/new');

    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Nueva' })),
    );
  });

  it('[F3 7.4] changing only the filters does not move the focus', async () => {
    const { harness } = await setup();
    link('Nueva orden').focus();

    await harness.navigateByUrl('/payins?status=SETTLED');
    await harness.fixture.whenStable();

    expect(document.activeElement).toBe(link('Nueva orden'));
  });

  it('[1.6] the logout action returns to /login', async () => {
    const { logout, expectLogout, router } = await setup();

    fireEvent.click(logout());
    expectLogout().flush(null, { status: 204, statusText: 'No Content' });

    await vi.waitFor(() => expect(router.url).toBe('/login'));
  });

  it('[1.6] a failed logout shows its message and can be retried', async () => {
    const { logout, expectLogout, router } = await setup();

    fireEvent.click(logout());
    expectLogout().flush(
      { code: 'CSRF_INVALID', trace_id: 'bff-trace' },
      { status: 403, statusText: 'Forbidden' },
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Recarga la página e intenta de nuevo.');
    expect(router.url).not.toBe('/login');

    fireEvent.click(logout());
    expectLogout();
  });

  it('[11.2] the icon that replaces the logout text on phones is decorative', async () => {
    // Found by its name: the text stays for screen readers when the icon is what is seen.
    const { logout } = await setup();

    expect(logout().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('[F3 8.7] has no axe violations', async () => {
    const { harness } = await setup();

    await expectNoAxeViolations(harness.fixture.nativeElement);
  });
});

describe('console routes', () => {
  async function open(url: string, session: boolean) {
    TestBed.configureTestingModule({
      providers: [...http, provideRouter(routes)],
    });
    const harness = await RouterTestingHarness.create();
    const backend = TestBed.inject(HttpTestingController);
    const navigation = harness.navigateByUrl(url);
    const read = await vi.waitFor(() => backend.expectOne('/api/session'));
    if (session) {
      read.flush({ merchant_name: 'Comercio Demo' });
    } else {
      read.flush(
        { code: 'UNAUTHENTICATED', trace_id: 'bff-trace' },
        { status: 401, statusText: 'Unauthorized' },
      );
    }
    await navigation;
    return { harness, router: TestBed.inject(Router) };
  }

  it.each(['/payins', '/payins/new', '/payins/some-id', '/exceptions', '/balances', '/'])(
    '[F3 7.1] %s without a session goes to /login',
    async (url) => {
      const { router } = await open(url, false);

      expect(router.url).toBe('/login');
      expect(screen.queryByRole('navigation')).toBeNull();
    },
  );

  it.each([
    ['/', 'Nueva orden de cobro'],
    ['/payins/new', 'Nueva orden de cobro'],
    ['/payins', 'Órdenes'],
    ['/payins/some-id', 'Detalle de la orden'],
    ['/exceptions', 'Órdenes en revisión'],
    ['/balances', 'Saldos'],
  ])('[F3 7.3] %s opens "%s" inside the layout', async (url, heading) => {
    await open(url, true);

    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeTruthy();
  });

  it.each([
    ['En revisión', '/exceptions', 'Órdenes en revisión'],
    ['Saldos', '/balances', 'Saldos'],
  ])('[F3 7.3] [F3 7.4] "%s" opens %s, is marked and focuses its heading', async (name, url, heading) => {
    const { harness, router } = await open('/payins', true);
    const link = () => within(screen.getByRole('navigation', { name: 'Consola' })).getByRole('link', { name });
    expect(link().getAttribute('aria-current')).toBeNull();

    fireEvent.click(link());
    await vi.waitFor(() => expect(router.url).toBe(url));
    await harness.fixture.whenStable();

    expect(link().getAttribute('aria-current')).toBe('page');
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: heading })),
    );
  });
});
