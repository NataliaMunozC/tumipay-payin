import { Clipboard } from '@angular/cdk/clipboard';
import { fireEvent, render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { AmountDisplay } from './amount-display';
import * as stories from './amount-display.stories';

describe('AmountDisplay', () => {
  async function setup(inputs: { locale?: string; copyable?: boolean } = {}) {
    const copy = vi.fn((text: string) => text !== '');
    const view = await render(AmountDisplay, {
      inputs: { amount: 1250500000n, decimals: 6, asset: 'USDC', ...inputs },
      providers: [{ provide: Clipboard, useValue: { copy } }],
    });
    return { ...view, copy };
  }

  it('[3.5] shows the amount followed by the asset', async () => {
    await setup();

    expect(screen.getByText('1,250.50 USDC')).toBeTruthy();
  });

  it('[3.5] shows the amount in the given locale', async () => {
    await setup({ locale: 'es-CO' });

    expect(screen.getByText('1.250,50 USDC')).toBeTruthy();
  });

  it.each(['es-419', 'es-CO'])(
    '[3.7] [11.5] copies the plain amount and confirms it, in %s',
    async (locale) => {
      const { copy } = await setup({ locale, copyable: true });

      fireEvent.click(screen.getByRole('button', { name: 'Copiar: Monto' }));

      expect(copy).toHaveBeenCalledExactlyOnceWith('1250.50');
      expect(await screen.findByText('Copiado')).toBeTruthy();
      await vi.waitFor(() =>
        expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe('Copiado: Monto'),
      );
    },
  );

  it('shows no copy action unless copyable', async () => {
    await setup();

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('[12.2] has stories for es-419, es-CO, 18 decimals and copyable', () => {
    expect(stories.default.component).toBe(AmountDisplay);
    expect(stories.Default.args?.locale ?? 'es-419').toBe('es-419');
    expect(stories.Colombia.args?.locale).toBe('es-CO');
    expect(stories.EighteenDecimals.args?.decimals).toBe(18);
    expect(stories.Copyable.args?.copyable).toBe(true);
  });

  it('[11.2] has no axe violations', async () => {
    const { container } = await setup({ copyable: true });

    await expectNoAxeViolations(container);
  });
});
