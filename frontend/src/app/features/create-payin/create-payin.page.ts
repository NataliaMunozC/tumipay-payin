import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, EMPTY, exhaustMap, finalize, Subject, tap } from 'rxjs';
import { ApiError } from '../../core/api-error';
import { errorMessage } from '../../core/error-messages';
import { SessionService } from '../../core/session.service';
import { AddressDisplay } from '../../shared/ui/address-display';
import { CreatePayinForm } from './create-payin-form';
import { CreatePayinStore } from './create-payin.store';

@Component({
  selector: 'app-create-payin-page',
  imports: [AddressDisplay, CreatePayinForm],
  providers: [CreatePayinStore],
  template: `
    <div class="mx-auto max-w-2xl p-6">
      <header class="flex items-center justify-between gap-4">
        <h1 #title tabindex="-1" class="text-2xl font-semibold text-brand-900">
          Nueva orden de cobro
        </h1>
        <button
          type="button"
          class="btn-primary shrink-0 max-sm:bg-transparent max-sm:p-2.5 max-sm:text-brand-900 max-sm:hover:bg-brand-100"
          [attr.aria-disabled]="pending()"
          (click)="logout$.next()"
        >
          <!-- On phones only the icon is seen; the text still names the button. -->
          <svg
            class="size-6 sm:hidden"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
          </svg>
          <span class="max-sm:sr-only">Cerrar sesión</span>
        </button>
      </header>
      @if (error(); as message) {
        <p role="alert" class="mt-4">{{ message }}</p>
      }
      @if (created(); as order) {
        <section
          class="mt-6 grid gap-6 rounded-card border border-brand-200 bg-white p-6"
          aria-labelledby="result-heading"
        >
          <div>
            <h2
              #resultHeading
              id="result-heading"
              tabindex="-1"
              class="text-xl font-semibold text-brand-900"
            >
              Orden creada
            </h2>
            <p class="mt-2">Comparte el enlace con el pagador para que complete el pago.</p>
          </div>
          <app-address-display navigable label="Enlace de pago" [value]="order.paymentUrl" />
          <app-address-display label="ID del pay-in (payin_id)" [value]="order.payinId" />
          <button
            type="button"
            class="btn-primary justify-self-start"
            (click)="store.reset(); title.focus()"
          >
            Crear otra orden
          </button>
        </section>
      } @else {
        <app-create-payin-form
          class="mt-6 block"
          [submitting]="store.state().kind === 'submitting'"
          [failure]="failure()"
          (submitted)="store.submit($event)"
        />
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreatePayinPage {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly store = inject(CreatePayinStore);

  protected readonly created = computed(() => {
    const state = this.store.state();
    return state.kind === 'created' ? state : null;
  });
  protected readonly failure = computed(() => {
    const state = this.store.state();
    return state.kind === 'failed' ? state.error : null;
  });
  private readonly resultHeading = viewChild<ElementRef<HTMLElement>>('resultHeading');

  protected readonly logout$ = new Subject<void>();
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // The form and its focused button are gone: the focus goes to what replaced them.
    effect(() => this.resultHeading()?.nativeElement.focus());

    this.logout$
      .pipe(
        exhaustMap(() => {
          this.pending.set(true);
          this.error.set(null);
          return this.session.logout().pipe(
            tap(() => void this.router.navigate(['/login'])),
            catchError((error: ApiError) => {
              this.error.set(errorMessage(error.code));
              return EMPTY;
            }),
            finalize(() => this.pending.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }
}
