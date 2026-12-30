import { render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { ConfirmationProgress } from './confirmation-progress';
import * as stories from './confirmation-progress.stories';

describe('ConfirmationProgress', () => {
  function setup(current: number, required: number) {
    return render(ConfirmationProgress, { inputs: { current, required } });
  }

  it('[7.5] shows "5 de 12" with an accessible name', async () => {
    await setup(5, 12);

    expect(screen.getByText('5 de 12')).toBeTruthy();
    const bar = screen.getByRole<HTMLProgressElement>('progressbar', {
      name: 'Confirmaciones de la red 5 de 12',
    });
    expect(bar.value).toBe(5);
    expect(bar.max).toBe(12);
  });

  it('[7.5] follows the confirmations that it receives', async () => {
    const { fixture } = await setup(0, 5);
    expect(screen.getByText('0 de 5')).toBeTruthy();

    fixture.componentRef.setInput('current', 5);
    fixture.detectChanges();

    expect(screen.getByText('5 de 5')).toBeTruthy();
    expect(screen.getByRole<HTMLProgressElement>('progressbar').value).toBe(5);
  });

  it.each([
    [0, 'Esta red solo necesita una confirmación. La estamos esperando.'],
    [1, 'La red ya confirmó la transferencia.'],
  ])(
    '[12.4] shows an adapted message, without a count, when one confirmation is required: %i received',
    async (current, message) => {
      const { container } = await setup(current, 1);

      expect(container.textContent?.trim()).toBe(message);
      expect(screen.queryByRole('progressbar')).toBeNull();
    },
  );

  it.each([
    [3, 5, '3 de 5'],
    [0, 1, '0 de 1'],
  ])(
    '[12.2] compact shows only the count, also for a single one: %i of %i',
    async (current, required, text) => {
      const { container } = await render(ConfirmationProgress, {
        inputs: { current, required, compact: true },
      });

      expect(container.textContent?.trim()).toBe(text);
      expect(screen.queryByRole('progressbar')).toBeNull();
    },
  );

  it('is not a live region, so a new confirmation is not announced', async () => {
    const { container } = await setup(5, 12);

    expect(
      container.querySelector('[aria-live], [role="status"], [role="alert"], output'),
    ).toBeNull();
  });

  it('[12.2] has stories for none, partial, complete and single confirmation', () => {
    expect(stories.default.component).toBe(ConfirmationProgress);
    expect(stories.None.args).toEqual({ current: 0, required: 12 });
    expect(stories.Partial.args).toEqual({ current: 5, required: 12 });
    expect(stories.Complete.args).toEqual({ current: 12, required: 12 });
    expect(stories.SinglePending.args).toEqual({ current: 0, required: 1 });
    expect(stories.SingleReceived.args).toEqual({ current: 1, required: 1 });
    expect(stories.Compact.args).toEqual({
      current: 5,
      required: 12,
      compact: true,
    });
  });

  it.each([
    [0, 12],
    [5, 12],
    [12, 12],
    [0, 1],
    [1, 1],
  ])('[11.2] has no axe violations: %i of %i', async (current, required) => {
    const { container } = await setup(current, required);

    await expectNoAxeViolations(container);
  });
});
