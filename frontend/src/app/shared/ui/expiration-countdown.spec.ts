import { render, screen } from '@testing-library/angular';
import { expectNoAxeViolations } from '../../../testing/axe';
import { ExpirationCountdown, ServerClock } from './expiration-countdown';
import * as stories from './expiration-countdown.stories';

const NOON = Date.parse('2026-12-29T12:00:00Z');
const CHECKING = 'Comprobando la orden…';

describe('ExpirationCountdown', () => {
  beforeEach(() => {
    // axe needs the real `setTimeout`, so each test that moves the time asks for it.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'Date'] });
  });
  afterEach(() => vi.useRealTimers());

  const clockAt = (serverTime: number): ServerClock => ({
    serverTime,
    receivedAt: performance.now(),
  });

  async function setup(expiresAt: string, clock = clockAt(NOON)) {
    const reachedZero = vi.fn();
    const view = await render(ExpirationCountdown, {
      inputs: { expiresAt, clock },
      on: { reachedZero },
    });
    const pass = (ms: number) => {
      vi.advanceTimersByTime(ms);
      view.fixture.detectChanges();
    };
    const set = (name: string, value: unknown) => {
      view.fixture.componentRef.setInput(name, value);
      view.fixture.detectChanges();
    };
    return { ...view, reachedZero, pass, set };
  }

  const shown = () => screen.getByRole('timer').textContent?.trim();

  it('[F2 7.1] shows the remaining time and updates it every second', async () => {
    const { pass } = await setup('2026-12-29T12:30:00Z');
    expect(shown()).toBe('Tiempo para pagar: 30:00');

    for (const expected of ['29:59', '29:58', '29:57']) {
      pass(1000);
      expect(shown()).toBe(`Tiempo para pagar: ${expected}`);
    }
  });

  it.each([
    ['2026-12-29T12:00:05Z', '0:05'],
    ['2026-12-29T12:59:59Z', '59:59'],
    ['2026-12-29T13:00:00Z', '1:00:00'],
    ['2026-12-30T12:00:00Z', '24:00:00'],
    // A part of a second still counts as time left.
    ['2026-12-29T12:00:00.200Z', '0:01'],
  ])('[F2 7.1] formats the time until %s as %s', async (expiresAt, expected) => {
    await setup(expiresAt);

    expect(shown()).toBe(`Tiempo para pagar: ${expected}`);
  });

  it('[F2 7.2] a wrong device clock, or one that changes, makes no difference', async () => {
    vi.setSystemTime(new Date('2031-05-05T05:05:05Z'));
    const { pass } = await setup('2026-12-29T12:30:00Z');
    expect(shown()).toBe('Tiempo para pagar: 30:00');

    vi.setSystemTime(new Date('2001-01-01T00:00:00Z'));
    pass(1000);

    expect(shown()).toBe('Tiempo para pagar: 29:59');
  });

  it('[F2 7.2] counts the time since the clock was received, and follows a newer one', async () => {
    const clock = clockAt(NOON);
    vi.advanceTimersByTime(10_000);
    const { set } = await setup('2026-12-29T12:30:00Z', clock);
    expect(shown()).toBe('Tiempo para pagar: 29:50');

    set('clock', clockAt(NOON + 60_000));

    expect(shown()).toBe('Tiempo para pagar: 29:00');
  });

  it('[F2 7.3] [F2 7.4] at zero says that it is checking, and reports it once', async () => {
    const { container, pass, reachedZero, set } = await setup('2026-12-29T12:00:02Z');
    pass(1000);
    expect(reachedZero).not.toHaveBeenCalled();

    pass(1000);
    expect(shown()).toBe(CHECKING);
    expect(reachedZero).toHaveBeenCalledTimes(1);

    pass(5000);
    // The answer of the BFF took longer to arrive than the previous one.
    set('clock', clockAt(NOON + 1000));
    pass(5000);

    expect(shown()).toBe(CHECKING);
    expect(reachedZero).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toMatch(/venci/i);
  });

  it('[F2 7.3] an order that is already overdue reports it too', async () => {
    const { reachedZero } = await setup('2026-12-29T11:00:00Z');

    expect(shown()).toBe(CHECKING);
    expect(reachedZero).toHaveBeenCalledTimes(1);
  });

  it('[F2 7.5] is not a live region', async () => {
    const { container } = await setup('2026-12-29T12:30:00Z');

    // The role `timer` is silent unless `aria-live` says otherwise.
    expect(
      container.querySelector('[aria-live], [role="status"], [role="alert"], output'),
    ).toBeNull();
  });

  it('stops counting when it is destroyed', async () => {
    const { fixture } = await setup('2026-12-29T12:30:00Z');

    fixture.destroy();

    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['minutes', stories.Minutes, /^Tiempo para pagar: \d+:\d\d$/],
    ['hours', stories.Hours, /^Tiempo para pagar: \d+:\d\d:\d\d$/],
    ['zero', stories.Zero, /^Comprobando la orden…$/],
  ])('[F2 11.1] has a story for %s', async (_, story, expected) => {
    expect(stories.default.component).toBe(ExpirationCountdown);

    await render(ExpirationCountdown, {
      inputs: story.args as { expiresAt: string; clock: ServerClock },
    });

    expect(shown()).toMatch(expected);
  });

  it.each(['2026-12-29T12:30:00Z', '2026-12-29T12:00:00Z'])(
    '[F2 11.2] has no axe violations: expires at %s',
    async (expiresAt) => {
      const { container } = await setup(expiresAt);

      await expectNoAxeViolations(container);
    },
  );
});
