import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { CatalogService } from '../../core/catalog.service';
import { errorMessage } from '../../core/error-messages';

@Component({
  selector: 'app-create-payin-form',
  imports: [ReactiveFormsModule],
  providers: [CatalogService],
  template: `
    @if (errorText(); as message) {
      <div class="mb-4 flex flex-wrap items-center gap-4">
        <p role="alert">{{ message }}</p>
        <button type="button" class="btn-primary" (click)="catalog.retry()">Reintentar</button>
      </div>
    }
    <form class="grid gap-4" [formGroup]="form">
      <div>
        <label class="field-label" for="asset">Activo</label>
        <select class="field" id="asset" formControlName="asset">
          <option value="">Selecciona un activo</option>
          @for (option of assets(); track option.asset) {
            <option [value]="option.asset">{{ option.asset }}</option>
          }
        </select>
      </div>
      <div>
        <label class="field-label" for="network">Red</label>
        <select class="field" id="network" formControlName="network">
          <option value="">Selecciona una red</option>
          @for (option of networks(); track option.network) {
            <option [value]="option.network">{{ option.network }}</option>
          }
        </select>
      </div>
      <button type="submit" class="btn-primary justify-self-start" [disabled]="!ready()">
        Crear orden de cobro
      </button>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreatePayinForm {
  protected readonly catalog = inject(CatalogService);

  protected readonly form = inject(NonNullableFormBuilder).group({ asset: '', network: '' });

  private readonly asset = toSignal(this.form.controls.asset.valueChanges, { initialValue: '' });

  protected readonly ready = computed(() => this.catalog.state().kind === 'ready');
  protected readonly errorText = computed(() => {
    const state = this.catalog.state();
    return state.kind === 'failed' ? errorMessage(state.error.code) : null;
  });
  protected readonly assets = computed(() => {
    const state = this.catalog.state();
    return state.kind === 'ready' ? state.assets : [];
  });
  protected readonly networks = computed(() => this.networksOf(this.asset()));

  constructor() {
    this.form.controls.asset.valueChanges.pipe(takeUntilDestroyed()).subscribe((asset) => {
      const { network } = this.form.controls;
      if (!this.networksOf(asset).some((option) => option.network === network.value)) {
        network.reset();
      }
    });
  }

  private networksOf(asset: string) {
    return this.assets().find((option) => option.asset === asset)?.networks ?? [];
  }
}
