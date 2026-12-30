import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fireEvent, render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { Balance } from '../../data-access/api/models/balance';
import { BalancesPage } from './balances.page';

const USDC: Balance = { asset: 'USDC', amount: '125500000', decimals: 6 };
const USDT: Balance = { asset: 'USDT', amount: '0', decimals: 6 };

const LOADING = 'Cargando…';
const FAILED = 'No pudimos cargar los datos.';
const OUTDATED = 'No pudimos actualizar. Los datos pueden estar desactualizados.';

/** The date as the person reads it, in the time zone of the browser. */
function local(iso: string): string {
  const date = new Date(iso);
  const two = (value: number) => String(value).padStart(2, '0');
  const day = `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;
  return `${day} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

describe('BalancesPage', () => {
  afterEach(() => vi.useRealTimers());

  async function setup() {
    const view = await render(BalancesPage, {
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const backend = TestBed.inject(HttpTestingController);
    const answerAt = async (server_time: string, ...balances: Balance[]) => {
      backend.expectOne('/api/balances').flush({ balances, server_time });
      await view.fixture.whenStable();
    };
    const answer = (...balances: Balance[]) => answerAt('2026-12-30T18:00:00Z', ...balances);
    const fail = async () => {
      backend.expectOne('/api/balances').error(new ProgressEvent('error'));
      await view.fixture.whenStable();
    };
    const press = async (name: string) => {
      const button = screen.getByRole('button', { name });
      button.focus();
      fireEvent.click(button);
      await view.fixture.whenStable();
    };
    /** Each asset with its amount, as they are read. */
    const shown = () =>
      screen
        .queryAllByRole('term')
        .map((term) => [
          term.textContent?.trim(),
          term.nextElementSibling?.textContent?.trim(),
        ]);
    return { ...view, answer, answerAt, fail, press, shown };
  }

  it('[F3 1.8] shows one balance per asset, and zero is a balance', async () => {
    const { answer, shown } = await setup();

    await answer(USDC, USDT);

    expect(shown()).toEqual([
      ['USDC', '125.50 USDC'],
      ['USDT', '0.00 USDT'],
    ]);
  });

  it('[F3 1.8] shows an amount above 2^53 exactly, with the decimals of the BFF', async () => {
    const { answer, shown } = await setup();

    await answer({ asset: 'USDC', amount: '9007199254740993000000000000000001', decimals: 18 });

    expect(shown()).toEqual([['USDC', '9,007,199,254,740,993.000000000000000001 USDC']]);
  });

  it('[F3 1.8] "Actualizar" asks for the balances again', async () => {
    const { answer, shown } = await setup();
    await answer(USDC);

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    await answer({ ...USDC, amount: '0' });

    expect(shown()).toEqual([['USDC', '0.00 USDC']]);
  });

  it('[F3 8.1] [F3 8.3] [F3 8.7] announces the wait and the error, and retries without losing the focus', async () => {
    const { answer, fail, press, shown, container } = await setup();
    const status = screen.getByRole('status');
    expect(status.textContent).toContain(LOADING);
    await expectNoAxeViolations(container);

    await fail();
    expect(status.textContent).toContain(FAILED);
    expect(status.textContent).not.toContain(LOADING);
    await expectNoAxeViolations(container);

    await press('Reintentar');
    expect(status.textContent).toContain(LOADING);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reintentar' }));
    await answer(USDC);

    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent).not.toContain(FAILED);
    expect(status.textContent).not.toContain(LOADING);
    expect(shown()).toEqual([['USDC', '125.50 USDC']]);
    // The button is gone, so the focus goes to the heading.
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('[F3 8.4] [F3 8.6] an update that fails keeps the balances and their time, with a warning', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2031-05-05T05:05:05Z') });
    const { answer, answerAt, fail, press, shown, container } = await setup();
    await answer(USDC);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain(`Actualizado: ${local('2026-12-30T18:00:00Z')}`);

    await press('Actualizar');
    await fail();

    expect(shown()).toEqual([['USDC', '125.50 USDC']]);
    expect(status.textContent).toContain(OUTDATED);
    expect(status.textContent).toContain(local('2026-12-30T18:00:00Z'));
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    await expectNoAxeViolations(container);

    await press('Actualizar');
    await answerAt('2026-12-30T18:09:07Z', USDC);
    expect(status.textContent).not.toContain(OUTDATED);
    expect(status.textContent).toContain(local('2026-12-30T18:09:07Z'));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Actualizar' }));
  });

  it('[F3 8.7] has no axe violations', async () => {
    const { answer, container } = await setup();
    await answer(USDC, USDT);

    await expectNoAxeViolations(container);
  });
});
