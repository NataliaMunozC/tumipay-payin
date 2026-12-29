import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fireEvent, render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { errorInterceptor } from '../../core/error.interceptor';
import { AssetCatalog } from '../../data-access/api/models/asset-catalog';
import { CreatePayinRequest } from '../../data-access/api/models/create-payin-request';
import { CreatePayinForm } from './create-payin-form';

/** Differs from the real catalog, so a list written in the frontend cannot pass. */
const network = (name: string, decimals = 6) => ({
  network: name,
  decimals,
  required_confirmations: 3,
});
const catalog: AssetCatalog = {
  assets: [
    { asset: 'AAA', networks: [network('NORTH'), network('SOUTH', 2)] },
    { asset: 'BBB', networks: [network('SOUTH', 7), network('EAST')] },
  ],
};

const REQUIRED = 'Este campo es obligatorio.';
const INVALID_FORMAT = 'El formato no es válido.';
const NOT_POSITIVE = 'El valor debe ser mayor que cero.';
const TOO_MANY_DECIMALS = 'Tiene más decimales de los permitidos.';
const OUT_OF_RANGE = 'El valor está fuera del rango permitido.';

/** In the order of the page. */
const requiredLabels = [
  'Identificador de la orden',
  'Activo',
  'Red',
  'Monto',
  'Código de país',
  'Tipo de documento',
  'Número de documento',
  'Nombre o razón social',
  'Correo electrónico',
];
const optionalLabels = [
  'Descripción (opcional)',
  'Vencimiento en minutos (opcional)',
  'URL de webhook (opcional)',
  'Wallet de origen (opcional)',
];
const wallet = '0x52908400098527886E0F7030069857D2E4169EE7';

const validRequest: CreatePayinRequest = {
  client_order_id: 'ORDER-001',
  amount: '125500000',
  asset: 'AAA',
  network: 'NORTH',
  country_code: 'CO',
  payer: {
    document_type: 'NIT',
    document_number: '900123456',
    name: 'Empresa Demo',
    email: 'pagos@example.com',
  },
};

describe('CreatePayinForm', () => {
  async function setup() {
    const submitted = vi.fn<(request: CreatePayinRequest) => void>();
    const view = await render(CreatePayinForm, {
      on: { submitted },
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const backend = TestBed.inject(HttpTestingController);
    const select = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name });
    const submit = screen.getByRole<HTMLButtonElement>('button', { name: 'Crear orden de cobro' });
    const expectCatalog = () => backend.expectOne({ method: 'GET', url: '/api/assets' });

    async function respond(): Promise<void> {
      expectCatalog().flush(catalog);
      await view.fixture.whenStable();
    }
    async function fail(): Promise<void> {
      expectCatalog().flush(
        { code: 'INTERNAL_ERROR', trace_id: 'bff-trace' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await view.fixture.whenStable();
    }
    async function choose(name: string, value: string): Promise<void> {
      fireEvent.change(select(name), { target: { value } });
      await view.fixture.whenStable();
    }
    const options = (name: string) =>
      Array.from(select(name).options)
        .map((option) => option.value)
        .filter(Boolean);

    const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
    async function type(name: string, value: string): Promise<void> {
      fireEvent.input(field(name), { target: { value } });
      await view.fixture.whenStable();
    }
    async function fillRequired(): Promise<void> {
      await type('Identificador de la orden', 'ORDER-001');
      await choose('Activo', 'AAA');
      await choose('Red', 'NORTH');
      await type('Monto', '125.50');
      await choose('Código de país', 'CO');
      await choose('Tipo de documento', 'NIT');
      await type('Número de documento', '900123456');
      await type('Nombre o razón social', 'Empresa Demo');
      await type('Correo electrónico', 'pagos@example.com');
    }
    async function send(): Promise<void> {
      fireEvent.click(submit);
      await view.fixture.whenStable();
    }
    /** The error linked to the field, or null. Reads the ids, as a screen reader does. */
    function errorOf(name: string): string | null {
      const control = field(name);
      const linked = (control.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .filter(Boolean)
        .map((id) => {
          const element = document.getElementById(id);
          expect(element, `#${id}`).not.toBeNull();
          return element;
        });
      const error = linked.find((element) => element?.id.endsWith('-error'));
      expect(control.getAttribute('aria-invalid')).toBe(error ? 'true' : null);
      return error?.querySelector('[data-message]')?.textContent?.trim() ?? null;
    }

    return {
      ...view,
      submitted,
      select,
      submit,
      respond,
      fail,
      choose,
      options,
      field,
      type,
      fillRequired,
      send,
      errorOf,
    };
  }

  async function setupFilled() {
    const form = await setup();
    await form.respond();
    await form.fillRequired();
    return form;
  }

  it('[2.2] options come from the BFF', async () => {
    const { respond, choose, options } = await setup();
    await respond();

    expect(options('Activo')).toEqual(['AAA', 'BBB']);
    await choose('Activo', 'AAA');
    expect(options('Red')).toEqual(['NORTH', 'SOUTH']);
  });

  it('[2.3] shows only the networks of the selected asset', async () => {
    const { respond, choose, options } = await setup();
    await respond();

    expect(options('Red')).toEqual([]);
    await choose('Activo', 'BBB');
    expect(options('Red')).toEqual(['SOUTH', 'EAST']);
  });

  it('[2.4] clears a network the new asset does not support', async () => {
    const { respond, choose, select } = await setup();
    await respond();
    await choose('Activo', 'AAA');
    await choose('Red', 'NORTH');

    await choose('Activo', 'BBB');

    expect(select('Red').value).toBe('');
  });

  it('[2.4] keeps one it does support', async () => {
    const { respond, choose, select } = await setup();
    await respond();
    await choose('Activo', 'AAA');
    await choose('Red', 'SOUTH');

    await choose('Activo', 'BBB');

    expect(select('Red').value).toBe('SOUTH');
  });

  it('[2.6] on failure shows an error with retry and disables submit', async () => {
    const { fail, submit } = await setup();
    await fail();

    expect(screen.getByRole('alert').textContent).toContain('Ocurrió un error inesperado.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
    expect(submit.disabled).toBe(true);
  });

  it('[2.6] a successful retry enables the form', async () => {
    const { fail, respond, submit, options, fixture } = await setup();
    await fail();

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await fixture.whenStable();
    await respond();

    expect(screen.queryByRole('alert')).toBeNull();
    expect(submit.disabled).toBe(false);
    expect(options('Activo')).toEqual(['AAA', 'BBB']);
  });

  it('[3.4] a valid form emits one request, with the amount as a string of minor units', async () => {
    const { send, submitted, type, choose } = await setupFilled();
    await type('Descripción (opcional)', 'Factura 42');
    await type('Vencimiento en minutos (opcional)', '45');
    await type('URL de webhook (opcional)', 'https://example.com/hooks');
    await type('Wallet de origen (opcional)', wallet);

    await send();

    expect(submitted.mock.calls).toEqual([
      [
        {
          ...validRequest,
          description: 'Factura 42',
          expiration_minutes: 45,
          webhook_url: 'https://example.com/hooks',
          source_wallet_address: wallet,
        },
      ],
    ]);

    // The same amount on a pair with other decimals.
    await choose('Red', 'SOUTH');
    await send();
    expect(submitted.mock.lastCall?.[0].amount).toBe('12550');
  });

  it('[4.1] [4.3] each required field shows its message and no request is emitted', async () => {
    const { respond, send, submitted, errorOf } = await setup();
    await respond();
    for (const label of requiredLabels) {
      expect(errorOf(label), label).toBeNull();
    }

    await send();

    for (const label of requiredLabels) {
      expect(errorOf(label), label).toBe(REQUIRED);
    }
    // Color is never the only signal: each error also has its icon.
    const icons = document.querySelectorAll('.field-error > [aria-hidden="true"]');
    expect(icons.length).toBe(requiredLabels.length);
    for (const label of optionalLabels) {
      expect(errorOf(label), label).toBeNull();
    }
    expect(submitted).not.toHaveBeenCalled();
  });

  it.each(['', '   '])('[4.2] optional fields can be empty (%j)', async (blank) => {
    const { send, submitted, type } = await setupFilled();
    for (const label of optionalLabels) {
      await type(label, blank);
    }

    await send();

    expect(submitted.mock.calls).toEqual([[validRequest]]);
    // `toEqual` ignores keys with `undefined`.
    expect(Object.keys(submitted.mock.calls[0][0]).sort()).toEqual(
      Object.keys(validRequest).sort(),
    );
  });

  it.each([
    ['3.2', 'Monto', '1.1234567', TOO_MANY_DECIMALS],
    ['3.2', 'Monto', '1.1000000', TOO_MANY_DECIMALS],
    ['3.3', 'Monto', '', REQUIRED],
    ['3.3', 'Monto', '0', NOT_POSITIVE],
    ['3.3', 'Monto', '-5', NOT_POSITIVE],
    ['3.3', 'Monto', '1e6', INVALID_FORMAT],
    ['3.3', 'Monto', '1,5', INVALID_FORMAT],
    ['4.1', 'Nombre o razón social', '   ', REQUIRED],
    ['4.3', 'Correo electrónico', 'pagos', INVALID_FORMAT],
    ['4.3', 'Correo electrónico', 'pagos@example', INVALID_FORMAT],
    ['4.5', 'Vencimiento en minutos (opcional)', '4', OUT_OF_RANGE],
    ['4.5', 'Vencimiento en minutos (opcional)', '1441', OUT_OF_RANGE],
    ['4.5', 'Vencimiento en minutos (opcional)', '-5', OUT_OF_RANGE],
    ['4.5', 'Vencimiento en minutos (opcional)', '10.5', INVALID_FORMAT],
    ['4.5', 'Vencimiento en minutos (opcional)', 'abc', INVALID_FORMAT],
    ['4.7', 'URL de webhook (opcional)', 'http://example.com', INVALID_FORMAT],
    ['4.7', 'URL de webhook (opcional)', 'https://', INVALID_FORMAT],
    ['4.7', 'URL de webhook (opcional)', 'https:example.com', INVALID_FORMAT],
    ['4.7', 'URL de webhook (opcional)', 'example.com', INVALID_FORMAT],
    ['4.8', 'Wallet de origen (opcional)', wallet.slice(0, -1), INVALID_FORMAT],
    ['4.8', 'Wallet de origen (opcional)', `${wallet}0`, INVALID_FORMAT],
    ['4.8', 'Wallet de origen (opcional)', wallet.replace('E', 'G'), INVALID_FORMAT],
    ['4.8', 'Wallet de origen (opcional)', wallet.slice(2), INVALID_FORMAT],
    ['4.11', 'Identificador de la orden', 'a'.repeat(65), INVALID_FORMAT],
    ['4.11', 'Identificador de la orden', 'ORDER 1', INVALID_FORMAT],
    ['4.11', 'Identificador de la orden', 'ORDEÑ', INVALID_FORMAT],
  ])('[%s] %s rejects %j', async (_criterion, label, value, message) => {
    const { send, submitted, type, errorOf } = await setupFilled();
    await type(label, value);

    await send();

    expect(errorOf(label)).toBe(message);
    expect(submitted).not.toHaveBeenCalled();
  });

  it.each([
    ['4.5', 'Vencimiento en minutos (opcional)', '5'],
    ['4.5', 'Vencimiento en minutos (opcional)', '1440'],
    ['4.11', 'Identificador de la orden', 'a'],
    ['4.11', 'Identificador de la orden', `${'a'.repeat(62)}_-`],
  ])('[%s] %s accepts the limit %j', async (_criterion, label, value) => {
    const { send, submitted, type } = await setupFilled();
    await type(label, value);

    await send();

    expect(submitted).toHaveBeenCalledTimes(1);
  });

  it('[4.4] offers only ISO 3166-1 alpha-2 countries, and one is required', async () => {
    const { send, submitted, choose, options, errorOf } = await setupFilled();
    const countries = options('Código de país');

    expect(new Set(countries).size).toBe(249);
    expect(countries.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true);
    expect(countries).toEqual(expect.arrayContaining(['CO', 'MX', 'US']));
    // Well-formed, but not assigned by ISO.
    expect(countries).not.toContain('UK');
    expect(screen.getByRole('option', { name: 'CO - Colombia' })).toBeTruthy();

    await choose('Código de país', 'UK');
    await send();
    expect(errorOf('Código de país')).toBe(REQUIRED);
    expect(submitted).not.toHaveBeenCalled();
  });

  it('[4.10] offers the 4 document types', async () => {
    const { respond, options } = await setup();
    await respond();

    expect(options('Tipo de documento')).toEqual(['CC', 'CE', 'NIT', 'PASSPORT']);
  });

  it('[3.2] the decimal limit follows the selected asset and network', async () => {
    const { send, submitted, choose, type, errorOf } = await setupFilled();
    await type('Monto', '1.123456');
    await choose('Red', 'SOUTH');
    await send();
    expect(errorOf('Monto')).toBe(TOO_MANY_DECIMALS);

    // The network keeps its name; only the asset changes, and with it the decimals.
    await choose('Activo', 'BBB');
    expect(errorOf('Monto')).toBeNull();
    await choose('Activo', 'AAA');
    expect(errorOf('Monto')).toBe(TOO_MANY_DECIMALS);
    await choose('Red', 'NORTH');
    expect(errorOf('Monto')).toBeNull();

    await send();
    expect(submitted.mock.calls.map(([request]) => request.amount)).toEqual(['1123456']);
  });

  it('[3.2] without a pair, the amount format is not judged yet', async () => {
    const { send, submitted, choose, type, errorOf } = await setupFilled();
    await type('Monto', '1.1234567');
    await choose('Activo', '');

    await send();

    expect(errorOf('Monto')).toBeNull();
    expect(errorOf('Activo')).toBe(REQUIRED);
    expect(errorOf('Red')).toBe(REQUIRED);
    expect(submitted).not.toHaveBeenCalled();
  });

  it('[4.3] messages are linked through aria-describedby and leave when corrected', async () => {
    const { send, type, field, errorOf } = await setupFilled();
    const label = 'Vencimiento en minutos (opcional)';
    const hintId = field(label).getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(hintId)?.textContent).toContain('30 minutos');

    await type(label, '4');
    await send();
    const ids = field(label).getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(ids).toHaveLength(2);
    expect(ids).toContain(hintId);
    expect(errorOf(label)).toBe(OUT_OF_RANGE);

    await type(label, '5');
    expect(errorOf(label)).toBeNull();
    expect(field(label).getAttribute('aria-describedby')).toBe(hintId);
  });

  it('[4.9] focus moves to the first invalid field', async () => {
    const { send, type, field, submit } = await setupFilled();
    // Corrected in the opposite order of the page.
    await type('Correo electrónico', 'pagos');
    await type('Monto', '0');

    submit.focus();
    await send();
    expect(document.activeElement).toBe(field('Monto'));

    await type('Monto', '1');
    submit.focus();
    await send();
    expect(document.activeElement).toBe(field('Correo electrónico'));
  });

  it('[11.1] the form can be completed and submitted with the keyboard', async () => {
    const { container, field, submit, submitted, fixture } = await setupFilled();
    const focusable = Array.from(
      container.querySelectorAll<HTMLElement>('input, select, textarea, button, [tabindex]'),
    );

    // Native controls in the order of the page, and none out of the tab order.
    expect(focusable).toEqual([...[...requiredLabels, ...optionalLabels].map(field), submit]);
    for (const element of focusable) {
      expect(element.tabIndex).toBe(0);
      element.focus();
      expect(document.activeElement).toBe(element);
    }

    // jsdom does not turn Enter into a submission; `requestSubmit` is what the browser runs.
    field('Monto').form?.requestSubmit();
    await fixture.whenStable();
    expect(submitted).toHaveBeenCalledTimes(1);
  });

  it('[2.6] nothing is emitted while the catalog is not available', async () => {
    const { fail, submit, submitted, fixture } = await setup();
    await fail();

    submit.form?.requestSubmit();
    await fixture.whenStable();

    expect(submitted).not.toHaveBeenCalled();
    expect(screen.queryByText(REQUIRED)).toBeNull();
  });

  it('[11.2] has no axe violations with and without errors', async () => {
    const { respond, send, container } = await setup();
    await respond();
    await expectNoAxeViolations(container);

    await send();
    expect(screen.getAllByText(REQUIRED)).toHaveLength(requiredLabels.length);
    await expectNoAxeViolations(container);
  });
});
