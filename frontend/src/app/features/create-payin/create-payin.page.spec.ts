import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { fireEvent, render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { errorInterceptor } from '../../core/error.interceptor';
import { CreatePayinPage } from './create-payin.page';

@Component({ template: '' })
class Page {}

describe('CreatePayinPage', () => {
  async function setup() {
    const view = await render(CreatePayinPage, {
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
      routes: [{ path: 'login', component: Page }],
    });
    const backend = TestBed.inject(HttpTestingController);
    const button = screen.getByRole('button', { name: 'Cerrar sesión' });
    const expectLogout = () => backend.expectOne({ method: 'DELETE', url: '/api/session' });
    return { ...view, button, expectLogout, router: TestBed.inject(Router) };
  }

  it('[1.6] the logout action returns to /login', async () => {
    const { button, expectLogout, router } = await setup();

    fireEvent.click(button);
    expectLogout().flush(null, { status: 204, statusText: 'No Content' });

    await vi.waitFor(() => expect(router.url).toBe('/login'));
  });

  it('[1.6] a failed logout shows its message and can be retried', async () => {
    const { button, expectLogout, router } = await setup();

    fireEvent.click(button);
    expectLogout().flush(
      { code: 'CSRF_INVALID', trace_id: 'bff-trace' },
      { status: 403, statusText: 'Forbidden' },
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Recarga la página e intenta de nuevo.');
    expect(router.url).not.toBe('/login');

    fireEvent.click(button);
    expectLogout();
  });

  it('[11.2] has no axe violations', async () => {
    const { container } = await setup();

    await expectNoAxeViolations(container);
  });
});
