import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, EMPTY, exhaustMap, finalize, Subject, tap } from 'rxjs';
import { ApiError } from '../../core/api-error';
import { errorMessage } from '../../core/error-messages';
import { SessionService } from '../../core/session.service';
import { CreatePayinForm } from './create-payin-form';

@Component({
  selector: 'app-create-payin-page',
  imports: [CreatePayinForm],
  template: `
    <div class="mx-auto max-w-2xl p-6">
      <header class="flex flex-wrap items-center justify-between gap-4">
        <h1 class="text-2xl font-semibold text-brand-900">Nueva orden de cobro</h1>
        <button
          type="button"
          class="btn-primary"
          [attr.aria-disabled]="pending()"
          (click)="logout$.next()"
        >
          Cerrar sesión
        </button>
      </header>
      @if (error(); as message) {
        <p role="alert" class="mt-4">{{ message }}</p>
      }
      <app-create-payin-form class="mt-6 block" />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreatePayinPage {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected readonly logout$ = new Subject<void>();
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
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
