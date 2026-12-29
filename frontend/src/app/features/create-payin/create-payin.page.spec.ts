import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { fireEvent, render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { errorInterceptor } from '../../core/error.interceptor';
import { CreatePayinPage } from './create-payin.page';

const PAYIN_ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const PAYMENT_URL = 'http://localhost:4200/pay/test-link';
const UNEXPECTED = 'Ocurrió un error inesperado. Intenta de nuevo.';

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

  it('[11.2] the icon that replaces the logout text on phones is decorative', async () => {
    // Found by its name: the text stays for screen readers when the icon is what is seen.
    const { button } = await setup();

    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('[11.2] has no axe violations', async () => {
    const { container } = await setup();

    await expectNoAxeViolations(container);
  });

  describe('order creation', () => {
    async function setupFilled() {
      const copy = vi.fn((text: string) => text !== '');
      const view = await render(CreatePayinPage, {
        providers: [
          provideHttpClient(withInterceptors([errorInterceptor])),
          provideHttpClientTesting(),
          { provide: Clipboard, useValue: { copy } },
        ],
      });
      const { fixture } = view;
      const backend = TestBed.inject(HttpTestingController);
      backend.expectOne('/api/assets').flush({
        assets: [
          {
            asset: 'USDC',
            networks: [{ network: 'ETHEREUM', decimals: 6, required_confirmations: 12 }],
          },
        ],
      });
      await fixture.whenStable();

      const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
      async function fill(label: string, value: string): Promise<void> {
        const control = field(label);
        const change = control.tagName === 'SELECT' ? fireEvent.change : fireEvent.input;
        change(control, { target: { value } });
        await fixture.whenStable();
      }
      await fill('Identificador de la orden', 'ORDER-001');
      await fill('Activo', 'USDC');
      await fill('Red', 'ETHEREUM');
      await fill('Monto', '125.50');
      await fill('Código de país', 'CO');
      await fill('Tipo de documento', 'NIT');
      await fill('Número de documento', '900123456');
      await fill('Nombre o razón social', 'Empresa Demo');
      await fill('Correo electrónico', 'pagos@example.com');

      const submit = view.container.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      async function send(): Promise<void> {
        submit.focus();
        fireEvent.click(submit);
        await fixture.whenStable();
      }
      const expectCreation = () => backend.expectOne({ method: 'POST', url: '/api/payins' });
      async function reject(status: number, body: object): Promise<void> {
        expectCreation().flush({ trace_id: 'bff-trace', ...body }, { status, statusText: 'Error' });
        await fixture.whenStable();
      }
      async function accept(): Promise<void> {
        expectCreation().flush(
          { payin_id: PAYIN_ID, payment_url: PAYMENT_URL, status: 'CREATED' },
          { status: 201, statusText: 'Created' },
        );
        await fixture.whenStable();
      }
      /** The error linked to the field, as a screen reader finds it. */
      const errorOf = (label: string) =>
        (field(label).getAttribute('aria-describedby') ?? '')
          .split(' ')
          .filter((id) => id.endsWith('-error'))
          .map((id) =>
            document.getElementById(id)?.querySelector('[data-message]')?.textContent?.trim(),
          )[0] ?? null;

      return {
        ...view,
        backend,
        copy,
        field,
        fill,
        submit,
        send,
        expectCreation,
        reject,
        accept,
        errorOf,
      };
    }

    it('[5.9] submit is disabled while the request is in progress', async () => {
      const { submit, send, expectCreation } = await setupFilled();
      expect(submit.getAttribute('aria-disabled')).toBe('false');

      await send();
      expect(submit.getAttribute('aria-disabled')).toBe('true');
      // Not the native attribute: in a browser it takes the focus away, which jsdom does not show.
      expect(submit.disabled).toBe(false);
      expect(document.activeElement).toBe(submit);

      await send();
      submit.form?.requestSubmit();
      // Fails if there is more than one request.
      expectCreation();
    });

    it('[5.12] only the payment link opens in another tab', async () => {
      const { send, accept } = await setupFilled();
      await send();
      await accept();

      const links = screen.getAllByRole('link');
      expect(links.map((link) => link.getAttribute('href'))).toEqual([PAYMENT_URL]);
      expect(links[0].getAttribute('target')).toBe('_blank');
    });

    it('[5.12] shows the payment link with a copy action', async () => {
      const { send, accept, copy, container } = await setupFilled();
      await send();
      await accept();

      expect(screen.getByText(PAYMENT_URL)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Copiar: Enlace de pago' }));
      expect(copy).toHaveBeenCalledExactlyOnceWith(PAYMENT_URL);
      expect(container.querySelector('form')).toBeNull();
    });

    it('[5.13] shows the payin_id with a copy action', async () => {
      const { send, accept, copy } = await setupFilled();
      await send();
      await accept();

      expect(screen.getByText(PAYIN_ID)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Copiar: ID del pay-in (payin_id)' }));
      expect(copy).toHaveBeenCalledExactlyOnceWith(PAYIN_ID);
    });

    it('[5.3] BFF field errors appear on their controls and the first one gets focus', async () => {
      const { send, reject, accept, field, fill, errorOf } = await setupFilled();
      await send();
      // In the opposite order of the page.
      await reject(400, {
        code: 'VALIDATION_ERROR',
        field_errors: [
          { field: 'payer.email', code: 'INVALID_FORMAT' },
          { field: 'amount', code: 'OUT_OF_RANGE' },
        ],
      });

      expect(errorOf('Correo electrónico')).toBe('El formato no es válido.');
      expect(errorOf('Monto')).toBe('El valor está fuera del rango permitido.');
      expect(errorOf('Activo')).toBeNull();
      expect(document.activeElement).toBe(field('Monto'));
      expect(screen.queryByRole('alert')).toBeNull();

      // Each error leaves when its field changes, and the order can be sent again.
      await fill('Monto', '10');
      expect(errorOf('Monto')).toBeNull();
      expect(errorOf('Correo electrónico')).not.toBeNull();
      await fill('Correo electrónico', 'otro@example.com');
      await send();
      await accept();
      expect(screen.getByText(PAYMENT_URL)).toBeTruthy();
    });

    it('[5.3] an error of a field that the form does not have is shown on the form', async () => {
      const { send, reject } = await setupFilled();
      await send();
      await reject(400, {
        code: 'VALIDATION_ERROR',
        field_errors: [{ field: 'Idempotency-Key', code: 'REQUIRED' }],
      });

      expect(screen.getByRole('alert').textContent).toContain('Revisa los datos ingresados.');
    });

    it('[5.8] shows "Ya existe una orden con ese identificador" on that field', async () => {
      const { send, reject, field, errorOf } = await setupFilled();
      await send();
      await reject(409, { code: 'DUPLICATE_CLIENT_ORDER_ID' });

      const label = 'Identificador de la orden';
      expect(errorOf(label)).toBe('Ya existe una orden con ese identificador.');
      expect(document.activeElement).toBe(field(label));
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it.each([
      [403, 'CSRF_INVALID', 'Recarga la página e intenta de nuevo.'],
      [409, 'IDEMPOTENCY_KEY_REUSED', 'Revisa los datos y vuelve a enviar.'],
    ])('[10.2] errors without a field show their message: %i %s', async (status, code, message) => {
      const { send, reject } = await setupFilled();
      await send();
      await reject(status, { code });

      expect(screen.getByRole('alert').textContent?.trim()).toBe(message);
    });

    it.each(['network failure', '500'])(
      '[10.3] a %s keeps the data and offers a retry',
      async (failure) => {
        const { send, expectCreation, accept, field, fixture } = await setupFilled();
        await send();
        const first = expectCreation();
        if (failure === '500') {
          first.flush(
            { code: 'INTERNAL_ERROR', trace_id: 'bff-trace' },
            { status: 500, statusText: 'Error' },
          );
        } else {
          first.error(new ProgressEvent('error'));
        }
        await fixture.whenStable();

        expect(screen.getByRole('alert').textContent?.trim()).toBe(UNEXPECTED);
        expect(field('Identificador de la orden').value).toBe('ORDER-001');
        expect(field('Monto').value).toBe('125.50');
        expect(field('Correo electrónico').value).toBe('pagos@example.com');

        fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
        await fixture.whenStable();
        expect(screen.queryByRole('alert')).toBeNull();
        await accept();
        expect(screen.getByText(PAYMENT_URL)).toBeTruthy();
      },
    );

    it('[10.3] the retry repeats the same request with the same key', async () => {
      const { send, expectCreation, fixture } = await setupFilled();
      await send();
      const first = expectCreation();
      first.error(new ProgressEvent('error'));
      await fixture.whenStable();

      await send();
      const second = expectCreation();

      expect(second.request.body).toEqual(first.request.body);
      const key = first.request.headers.get('Idempotency-Key');
      expect(key).toBeTruthy();
      expect(second.request.headers.get('Idempotency-Key')).toBe(key);
    });

    it('[11.1] focus moves to the result heading, and both copy actions work with the keyboard', async () => {
      const { send, accept } = await setupFilled();
      await send();
      await accept();

      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Orden creada' }));
      const copyButtons = screen.getAllByRole('button', { name: /^Copiar: / });
      expect(copyButtons).toHaveLength(2);
      for (const button of copyButtons) {
        expect(button.tagName).toBe('BUTTON');
        expect(button.tabIndex).toBe(0);
        button.focus();
        expect(document.activeElement).toBe(button);
      }
    });

    it('[5.14] "Crear otra orden" opens an empty form ready to use', async () => {
      const { send, accept, backend, field, fixture } = await setupFilled();
      await send();
      await accept();

      const another = screen.getByRole('button', { name: 'Crear otra orden' });
      another.focus();
      fireEvent.click(another);
      await fixture.whenStable();

      expect(screen.queryByText(PAYMENT_URL)).toBeNull();
      expect(field('Identificador de la orden').value).toBe('');
      expect(field('Correo electrónico').value).toBe('');
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Nueva orden de cobro' }),
      );
      // The new form asks for the catalog again.
      backend.expectOne('/api/assets').flush({ assets: [] });
      await fixture.whenStable();
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Crear orden de cobro' }).disabled,
      ).toBe(false);
    });

    it('[11.2] the result and the form error have no axe violations', async () => {
      const { send, reject, accept, container } = await setupFilled();
      await send();
      await reject(500, { code: 'INTERNAL_ERROR' });
      await expectNoAxeViolations(container);

      await send();
      await accept();
      await expectNoAxeViolations(container);
    });
  });
});
