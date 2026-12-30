import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  IsActiveMatchOptions,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { catchError, EMPTY, exhaustMap, filter, finalize, Subject, tap } from 'rxjs';
import { ApiError } from '../../core/api-error';
import { errorMessage } from '../../core/error-messages';
import { SessionService } from '../../core/session.service';

const pathOf = (url: string) => url.split(/[?#]/)[0];

/** What every screen of the console shares: the navigation and the end of the session. */
@Component({
  selector: 'app-console-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <header class="border-b border-brand-200 bg-white">
      <div class="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3">
        <nav aria-label="Consola">
          <ul class="flex flex-wrap gap-x-6 gap-y-2">
            @for (screen of screens; track screen.path) {
              <li>
                <a
                  class="inline-block py-1 font-medium text-brand-600"
                  routerLinkActive="border-b-2 border-brand-900 text-brand-900"
                  ariaCurrentWhenActive="page"
                  [routerLinkActiveOptions]="samePath"
                  [routerLink]="screen.path"
                  >{{ screen.label }}</a
                >
              </li>
            }
          </ul>
        </nav>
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
      </div>
      @if (error(); as message) {
        <p role="alert" class="mx-auto max-w-7xl px-6 pb-3">{{ message }}</p>
      }
    </header>
    <router-outlet />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleLayout {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly screens = [
    { path: '/payins', label: 'Órdenes' },
    { path: '/payins/new', label: 'Nueva orden' },
    { path: '/exceptions', label: 'En revisión' },
    { path: '/balances', label: 'Saldos' },
  ];
  /** The filters of the list do not make it another screen. */
  protected readonly samePath: IsActiveMatchOptions = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  };

  protected readonly logout$ = new Subject<void>();
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.focusTheHeadingOfEachScreen();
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

  /** Without a page load, a screen reader would not notice the change of screen. */
  private focusTheHeadingOfEachScreen(): void {
    const navigation = this.router.getCurrentNavigation();
    // The first page of the visit is a normal load: the browser already places the focus.
    let shown = navigation?.previousNavigation
      ? null
      : pathOf(this.router.serializeUrl(navigation?.finalUrl ?? this.router.parseUrl('')));

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(({ urlAfterRedirects }) => {
        const path = pathOf(urlAfterRedirects);
        if (path !== shown) {
          shown = path;
          afterNextRender(() => this.focusHeading(), {
            injector: this.injector,
          });
        }
      });
  }

  private focusHeading(): void {
    const heading = this.host.nativeElement.querySelector<HTMLElement>('h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  }
}
