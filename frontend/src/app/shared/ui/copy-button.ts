import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Clipboard } from '@angular/cdk/clipboard';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, switchMap, timer } from 'rxjs';

type CopyResult = 'idle' | 'copied' | 'failed';

const CONFIRMATION_MS = 3000;
const FAILURE_MESSAGE = 'No se pudo copiar. Selecciona el texto y cópialo.';

/** Internal to `shared/ui`: the copy action of the components that show a value. */
@Component({
  selector: 'app-copy-button',
  template: `
    <button
      type="button"
      class="cursor-pointer rounded-button border border-brand-600 bg-white px-4 py-1 text-sm font-medium text-brand-900 hover:bg-brand-100"
      [attr.aria-label]="'Copiar: ' + label()"
      (click)="copy()"
    >
      Copiar
    </button>
    @switch (result()) {
      @case ('copied') {
        <span class="text-sm font-medium text-brand-900">
          <span aria-hidden="true">✓</span>
          <span>Copiado</span>
        </span>
      }
      @case ('failed') {
        <span class="text-sm font-medium text-brand-900">{{ failureMessage }}</span>
      }
    }
  `,
  host: { class: 'inline-flex flex-wrap items-center gap-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CopyButton {
  private readonly clipboard = inject(Clipboard);
  private readonly announcer = inject(LiveAnnouncer);

  /** The exact text that is copied. */
  readonly value = input.required<string>();
  /** Names the copied value for screen readers. */
  readonly label = input.required<string>();

  protected readonly failureMessage = FAILURE_MESSAGE;
  /** Returns to `idle` when the value changes: the new one has not been copied. */
  protected readonly result = linkedSignal<string, CopyResult>({
    source: this.value,
    computation: () => 'idle',
  });

  private readonly copied$ = new Subject<void>();

  constructor() {
    this.copied$
      .pipe(
        // Copying again restarts the time that the confirmation stays visible.
        switchMap(() => timer(CONFIRMATION_MS)),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        // A failure stays visible, because it asks the person to do something.
        if (this.result() === 'copied') {
          this.result.set('idle');
        }
      });
  }

  protected copy(): void {
    if (this.clipboard.copy(this.value())) {
      this.result.set('copied');
      this.copied$.next();
      void this.announcer.announce(`Copiado: ${this.label()}`);
    } else {
      this.result.set('failed');
      void this.announcer.announce(FAILURE_MESSAGE);
    }
  }
}
