import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Asset } from '../../data-access/api/models/asset';
import { PAYIN_STATUS } from '../../data-access/api/models/payin-status-array';
import { STATUS_PRESENTATION } from '../../shared/ui/status-presentation';
import { hasInvalidRange, networksOf, NO_FILTERS, PayinFilters } from './payin-query';

/** The form of the filters. It asks for nothing: the page decides what to do with them. */
@Component({
  selector: 'app-payin-filters',
  imports: [ReactiveFormsModule],
  template: `
    <form
      class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      aria-label="Filtros"
      [formGroup]="form"
      (ngSubmit)="submit()"
    >
      <div>
        <label class="field-label" for="filter-status">Estado</label>
        <select id="filter-status" class="field" formControlName="status">
          <option value="">Todos</option>
          @for (status of statuses; track status.value) {
            <option [value]="status.value">{{ status.label }}</option>
          }
        </select>
      </div>
      <div>
        <label class="field-label" for="filter-asset">Activo</label>
        <select id="filter-asset" class="field" formControlName="asset">
          <option value="">Todos</option>
          @for (option of catalog(); track option.asset) {
            <option [value]="option.asset">{{ option.asset }}</option>
          }
        </select>
      </div>
      <div>
        <label class="field-label" for="filter-network">Red</label>
        <select id="filter-network" class="field" formControlName="network">
          <option value="">Todas</option>
          @for (network of networks(); track network) {
            <option [value]="network">{{ network }}</option>
          }
        </select>
      </div>
      <div>
        <label class="field-label" for="filter-from">Desde</label>
        <input
          #from
          id="filter-from"
          class="field"
          type="date"
          formControlName="from"
          [attr.aria-invalid]="invalidRange() ? true : null"
          [attr.aria-describedby]="invalidRange() ? 'filter-from-error' : null"
        />
        @if (invalidRange()) {
          <p id="filter-from-error" class="field-error">
            <span aria-hidden="true">⚠</span>
            <span>La fecha inicial no puede ser posterior a la final.</span>
          </p>
        }
      </div>
      <div>
        <label class="field-label" for="filter-to">Hasta</label>
        <input id="filter-to" class="field" type="date" formControlName="to" />
      </div>
      <div>
        <label class="field-label" for="filter-q">Buscar</label>
        <input
          id="filter-q"
          class="field"
          type="text"
          autocomplete="off"
          aria-describedby="filter-q-hint"
          formControlName="q"
        />
        <p id="filter-q-hint" class="field-hint">
          Identificador, referencia o hash de la transacción, completos.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-4 sm:col-span-full">
        <button type="submit" class="btn-primary">Filtrar</button>
        <button
          type="button"
          class="cursor-pointer font-medium text-brand-600 underline"
          (click)="clear()"
        >
          Limpiar filtros
        </button>
      </div>
    </form>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayinFiltersForm {
  private readonly injector = inject(Injector);
  private readonly from = viewChild.required<ElementRef<HTMLInputElement>>('from');

  /** The filters of the URL. A new value replaces what is in the form. */
  readonly filters = input.required<PayinFilters>();
  readonly catalog = input.required<readonly Asset[]>();
  readonly applied = output<PayinFilters>();

  protected readonly form = inject(NonNullableFormBuilder).group<PayinFilters>({
    ...NO_FILTERS,
  });
  protected readonly statuses = PAYIN_STATUS.map((value) => ({
    value,
    label: STATUS_PRESENTATION[value].label,
  }));
  protected readonly networks = computed(() => networksOf(this.catalog()));
  protected readonly invalidRange = signal(false);

  constructor() {
    effect(() => {
      this.form.setValue(this.filters());
      this.invalidRange.set(hasInvalidRange(this.filters()));
    });
  }

  protected submit(): void {
    const filters = this.form.getRawValue();
    this.invalidRange.set(hasInvalidRange(filters));
    if (this.invalidRange()) {
      // After the render, so a screen reader finds the message already linked to the field.
      afterNextRender(() => this.from().nativeElement.focus(), {
        injector: this.injector,
      });
      return;
    }
    this.applied.emit(filters);
  }

  protected clear(): void {
    // Also here: if the URL has no filters, `filters` does not change.
    this.form.setValue(NO_FILTERS);
    this.invalidRange.set(false);
    this.applied.emit(NO_FILTERS);
  }
}
