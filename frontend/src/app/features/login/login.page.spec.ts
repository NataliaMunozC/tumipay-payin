import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { fireEvent, render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { errorInterceptor } from '../../core/error.interceptor';
import { LoginPage } from './login.page';

@Component({ template: '' })
class Page {}

describe('LoginPage', () => {
  async function setup() {
    const view = await render(LoginPage, {
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
      routes: [
        { path: 'login', component: Page },
        { path: 'payins/new', component: Page },
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const button = screen.getByRole('button', { name: 'Entrar como comercio demo' });
    const expectRequest = (method: string) =>
      backend.expectOne({ method, url: '/api/session' });
    return { ...view, button, expectRequest, router: TestBed.inject(Router) };
  }

  const noContent = { status: 204, statusText: 'No Content' };

  it('[1.1] "Entrar como comercio demo" opens /payins/new', async () => {
    const { button, expectRequest, router } = await setup();

    fireEvent.click(button);
    expectRequest('GET').flush({ merchant_name: 'Comercio Demo' });
    expectRequest('POST').flush(null, noContent);
    expectRequest('GET').flush({ merchant_name: 'Comercio Demo' });

    await vi.waitFor(() => expect(router.url).toBe('/payins/new'));
  });

  it('[1.1] ignores a second click while the login is in progress', async () => {
    const { button, expectRequest, fixture } = await setup();

    fireEvent.click(button);
    fireEvent.click(button);
    await fixture.whenStable();

    expect(button.getAttribute('aria-disabled')).toBe('true');
    expectRequest('GET');
  });

  it('a failed login shows its translated message and can be retried', async () => {
    const { button, expectRequest } = await setup();

    fireEvent.click(button);
    expectRequest('GET').flush({ merchant_name: 'Comercio Demo' });
    expectRequest('POST').flush(
      { code: 'CSRF_INVALID', trace_id: 'bff-trace' },
      { status: 403, statusText: 'Forbidden' },
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Recarga la página e intenta de nuevo.');
    expect(button.getAttribute('aria-disabled')).toBe('false');

    fireEvent.click(button);
    expectRequest('GET');
  });

  // jsdom does not turn Enter into a click: a native, focusable button is what guarantees it.
  it('[11.1] works with the keyboard', async () => {
    const { button } = await setup();

    expect(button.tagName).toBe('BUTTON');
    button.focus();
    expect(document.activeElement).toBe(button);
  });

  it('[11.2] has no axe violations', async () => {
    const { container } = await setup();

    await expectNoAxeViolations(container);
  });
});
