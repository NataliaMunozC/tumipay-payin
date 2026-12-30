import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, EMPTY, exhaustMap, finalize, Subject, tap } from 'rxjs';
import { ApiError } from '../../core/api-error';
import { errorMessage } from '../../core/error-messages';
import { SessionService } from '../../core/session.service';

@Component({
  selector: 'app-login-page',
  template: `
    <div class="mx-auto max-w-md p-6">
      <h1 class="text-2xl font-semibold text-brand-900">Consola del comercio</h1>
      <p class="mt-2 text-muted">Entorno de prueba: el ingreso es simulado y no pide contraseña.</p>
      <button
        type="button"
        class="btn-primary mt-6"
        [attr.aria-disabled]="pending()"
        (click)="login$.next()"
      >
        Entrar como comercio demo
      </button>
      @if (error(); as message) {
        <p role="alert" class="mt-4">{{ message }}</p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected readonly login$ = new Subject<void>();
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.login$
      .pipe(
        // `aria-disabled` keeps the focus on the button; `exhaustMap` ignores the extra clicks.
        exhaustMap(() => {
          this.pending.set(true);
          this.error.set(null);
          return this.session.login().pipe(
            tap(() => void this.router.navigate(['/payins/new'])),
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
