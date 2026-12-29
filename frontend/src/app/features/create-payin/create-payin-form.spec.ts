import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fireEvent, render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { errorInterceptor } from '../../core/error.interceptor';
import { AssetCatalog } from '../../data-access/api/models/asset-catalog';
import { CreatePayinForm } from './create-payin-form';

/** Differs from the real catalog, so a list written in the frontend cannot pass. */
const network = (name: string) => ({ network: name, decimals: 6, required_confirmations: 3 });
const catalog: AssetCatalog = {
  assets: [
    { asset: 'AAA', networks: [network('NORTH'), network('SOUTH')] },
    { asset: 'BBB', networks: [network('SOUTH'), network('EAST')] },
  ],
};

describe('CreatePayinForm', () => {
  async function setup() {
    const view = await render(CreatePayinForm, {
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

    return { ...view, select, submit, respond, fail, choose, options };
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

  it('[11.2] has no axe violations', async () => {
    const { respond, container } = await setup();
    await respond();

    await expectNoAxeViolations(container);
  });
});
