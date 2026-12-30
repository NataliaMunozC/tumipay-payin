import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fireEvent, render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { Balance } from '../../data-access/api/models/balance';
import { BalancesPage } from './balances.page';

const USDC: Balance = { asset: 'USDC', amount: '125500000', decimals: 6 };
const USDT: Balance = { asset: 'USDT', amount: '0', decimals: 6 };

describe('BalancesPage', () => {
  async function setup() {
    const view = await render(BalancesPage, {
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const backend = TestBed.inject(HttpTestingController);
    const answer = async (...balances: Balance[]) => {
      backend.expectOne('/api/balances').flush({ balances, server_time: '2026-12-30T18:00:00Z' });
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
    return { ...view, answer, shown };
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

  it('[F3 8.7] has no axe violations', async () => {
    const { answer, container } = await setup();
    await answer(USDC, USDT);

    await expectNoAxeViolations(container);
  });
});
