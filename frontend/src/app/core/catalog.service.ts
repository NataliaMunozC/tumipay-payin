import { inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith, Subject, switchMap } from 'rxjs';
import { Asset } from '../data-access/api/models/asset';
import { AssetsService } from '../data-access/api/services/assets.service';
import { ApiError } from './api-error';

export type CatalogState =
  | { kind: 'loading' }
  | { kind: 'ready'; assets: Asset[] }
  | { kind: 'failed'; error: ApiError };

const LOADING: CatalogState = { kind: 'loading' };

/** The assets and networks the BFF supports. Loads when created; provided by whoever shows them. */
@Injectable()
export class CatalogService {
  private readonly api = inject(AssetsService);
  private readonly reload$ = new Subject<void>();

  readonly state = toSignal(
    this.reload$.pipe(
      startWith(undefined),
      switchMap(() =>
        this.api.listAssets().pipe(
          map(({ assets }): CatalogState => ({ kind: 'ready', assets })),
          // Inside `switchMap`: an error becomes a state and `retry` keeps working.
          catchError((error: ApiError) => of<CatalogState>({ kind: 'failed', error })),
          startWith(LOADING),
        ),
      ),
    ),
    { initialValue: LOADING },
  );

  retry(): void {
    this.reload$.next();
  }
}
