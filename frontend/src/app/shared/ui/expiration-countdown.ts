import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';

/** The time of the BFF, and when it was received according to `performance.now()`. */
export interface ServerClock {
  /** Milliseconds since the epoch. */
  serverTime: number;
  receivedAt: number;
}

/**
 * The time left to pay, by the clock of the BFF. At zero it does not say that the order expired:
 * only the BFF decides that. `role="timer"` is not announced every second.
 */
@Component({
  selector: 'app-expiration-countdown',
  template: `
    <p role="timer">
      @if (ended()) {
        Comprobando la orden…
      } @else {
        <span class="text-sm text-muted">Tiempo para pagar:</span>&ngsp;
        <span class="font-medium tabular-nums">{{ text() }}</span>
      }
    </p>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpirationCountdown {
  /** As the backend reports it. */
  readonly expiresAt = input.required<string>();
  readonly clock = input.required<ServerClock>();
  /** Once per expiration time. */
  readonly reachedZero = output();

  /** Unlike `Date.now()`, it ignores changes to the clock of the device. */
  private readonly now = signal(performance.now());
  private readonly secondsLeft = computed(() => {
    const { serverTime, receivedAt } = this.clock();
    // A clock received after the last tick is newer than `now`.
    const elapsed = Math.max(0, this.now() - receivedAt);
    return Math.max(0, Math.ceil((Date.parse(this.expiresAt()) - serverTime - elapsed) / 1000));
  });
  /** Stays at zero, even if the next clock is slightly behind. */
  protected readonly ended = linkedSignal<{ expiresAt: string; zero: boolean }, boolean>({
    source: () => ({ expiresAt: this.expiresAt(), zero: this.secondsLeft() === 0 }),
    computation: ({ expiresAt, zero }, previous) =>
      zero || (previous?.source.expiresAt === expiresAt && previous.value),
  });
  protected readonly text = computed(() => format(this.secondsLeft()));

  constructor() {
    interval(1000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.now.set(performance.now()));

    effect(() => {
      if (this.ended()) {
        this.reachedZero.emit();
      }
    });
  }
}

/** `m:ss`, or `h:mm:ss` from one hour. */
function format(total: number): string {
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = twoDigits(total % 60);
  return hours > 0 ? `${hours}:${twoDigits(minutes)}:${seconds}` : `${minutes}:${seconds}`;
}
