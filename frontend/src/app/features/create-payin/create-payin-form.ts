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
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { merge } from 'rxjs';
import { ApiError, UNKNOWN_ERROR } from '../../core/api-error';
import { CatalogService } from '../../core/catalog.service';
import { errorMessage, fieldErrorMessage } from '../../core/error-messages';
import { CreatePayinRequest } from '../../data-access/api/models/create-payin-request';
import { DocumentType } from '../../data-access/api/models/document-type';
import { DOCUMENT_TYPE } from '../../data-access/api/models/document-type-array';
import { toMinorUnits } from '../../shared/money/to-minor-units';
import { COUNTRY_CODES } from './country-codes';
import * as rules from './create-payin-validators';

interface Option {
  value: string;
  label: string;
}

interface Field {
  id: string;
  label: string;
  control: FormControl<string>;
  required?: boolean;
  hint?: string;
  /** Text inputs only. */
  type?: 'text' | 'email' | 'url';
  inputMode?: 'decimal' | 'numeric';
  /** Its presence turns the field into a list. */
  options?: () => Option[];
  placeholder?: string;
}

const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  CC: 'Cédula de ciudadanía (CC)',
  CE: 'Cédula de extranjería (CE)',
  NIT: 'NIT',
  PASSPORT: 'Pasaporte',
};

const DOCUMENT_TYPES: Option[] = DOCUMENT_TYPE.map((value) => ({
  value,
  label: DOCUMENT_TYPE_LABELS[value],
}));

const countryNames = new Intl.DisplayNames('es', { type: 'region' });
const COUNTRIES: Option[] = COUNTRY_CODES.map((value) => ({
  value,
  label: `${value} - ${countryNames.of(value) ?? value}`,
}));

/** The errors that belong to a field, with their message. */
function fieldErrorsOf({ code, fieldErrors }: ApiError): { field: string; message: string }[] {
  if (code === 'DUPLICATE_CLIENT_ORDER_ID') {
    return [{ field: 'client_order_id', message: errorMessage(code) }];
  }
  return fieldErrors.map(({ field, code }) => ({
    field,
    message: fieldErrorMessage(code),
  }));
}

const toOption = (value: string): Option => ({ value, label: value });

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
    <form class="grid gap-8" [formGroup]="form" (ngSubmit)="submit()">
      @for (section of sections; track section.legend) {
        <fieldset class="grid gap-4">
          <legend class="mb-4 text-lg font-semibold text-brand-900">{{ section.legend }}</legend>
          @for (field of section.fields; track field.id) {
            @let error = errors()[field.id];
            <div>
              <label class="field-label" [attr.for]="field.id">{{ field.label }}</label>
              @if (field.options) {
                <select
                  class="field"
                  [id]="field.id"
                  [formControl]="field.control"
                  [attr.aria-required]="field.required"
                  [attr.aria-invalid]="error ? true : null"
                  [attr.aria-describedby]="describedBy(field, error)"
                >
                  <option value="">{{ field.placeholder }}</option>
                  @for (option of field.options(); track option.value) {
                    <option [value]="option.value">{{ option.label }}</option>
                  }
                </select>
              } @else {
                <input
                  class="field"
                  autocomplete="off"
                  [type]="field.type ?? 'text'"
                  [id]="field.id"
                  [formControl]="field.control"
                  [attr.inputmode]="field.inputMode"
                  [attr.aria-required]="field.required"
                  [attr.aria-invalid]="error ? true : null"
                  [attr.aria-describedby]="describedBy(field, error)"
                />
              }
              @if (field.hint) {
                <p class="field-hint" [id]="field.id + '-hint'">{{ field.hint }}</p>
              }
              @if (error) {
                <p class="field-error" [id]="field.id + '-error'">
                  <span aria-hidden="true">⚠</span>
                  <span data-message>{{ error }}</span>
                </p>
              }
            </div>
          }
        </fieldset>
      }
      <div class="grid justify-items-start gap-4">
        @if (formError(); as message) {
          <p role="alert">{{ message }}</p>
        }
        <!-- While submitting, aria-disabled keeps the focus on the button. -->
        <button
          type="submit"
          class="btn-primary"
          [disabled]="!ready()"
          [attr.aria-disabled]="submitting()"
        >
          {{ submitLabel() }}
        </button>
      </div>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreatePayinForm {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly catalog = inject(CatalogService);

  /** Whether the parent is sending a request. */
  readonly submitting = input(false);
  /** Why the BFF did not create the last order. Each failure is a new object. */
  readonly failure = input<ApiError | null>(null);
  /** A valid request. The parent sends it. */
  readonly submitted = output<CreatePayinRequest>();

  // The names are those of the contract, so `field_errors` of the BFF point to their control.
  protected readonly form = this.fb.group({
    client_order_id: ['', [rules.required, rules.clientOrderId]],
    asset: ['', rules.required],
    network: ['', rules.required],
    amount: ['', rules.required],
    country_code: ['', rules.required],
    payer: this.fb.group({
      document_type: ['', rules.required],
      document_number: ['', rules.required],
      name: ['', rules.required],
      email: ['', [rules.required, rules.email]],
    }),
    description: '',
    expiration_minutes: ['', rules.expirationMinutes],
    webhook_url: ['', rules.httpsUrl],
    source_wallet_address: ['', rules.evmAddress],
  });

  private readonly asset = toSignal(this.form.controls.asset.valueChanges, { initialValue: '' });
  private readonly formEvent = toSignal(this.form.events);
  /** Errors appear after the first attempt, and from then on follow each change. */
  private readonly attempted = signal(false);

  protected readonly ready = computed(() => this.catalog.state().kind === 'ready');
  protected readonly errorText = computed(() => {
    const state = this.catalog.state();
    return state.kind === 'failed' ? errorMessage(state.error.code) : null;
  });
  private readonly assets = computed(() => {
    const state = this.catalog.state();
    return state.kind === 'ready' ? state.assets : [];
  });
  private readonly assetOptions = computed(() => this.assets().map(({ asset }) => toOption(asset)));
  private readonly networkOptions = computed(() =>
    this.networksOf(this.asset()).map(({ network }) => toOption(network)),
  );

  protected readonly sections = this.buildSections();
  private readonly fields = this.sections.flatMap((section) => section.fields);

  /** The message of each invalid field, by field id. */
  protected readonly errors = computed<Partial<Record<string, string>>>(() => {
    this.formEvent(); // Controls are not signals: this recalculates after each form change.
    if (!this.attempted()) {
      return {};
    }
    return Object.fromEntries(
      this.fields
        .filter(({ control }) => control.invalid)
        .map(({ id, control }) => [
          id,
          control.getError('message') ?? fieldErrorMessage(control.getError('code')),
        ]),
    );
  });

  /** The failure that no field can show. */
  protected readonly formError = computed(() => {
    const failure = this.failure();
    if (!failure) {
      return null;
    }
    const fieldErrors = fieldErrorsOf(failure);
    const allShown = fieldErrors.length > 0 && fieldErrors.every(({ field }) => this.fieldOf(field));
    return allShown ? null : errorMessage(failure.code);
  });
  protected readonly submitLabel = computed(() => {
    if (this.submitting()) {
      return 'Creando orden…';
    }
    // The BFF may answer the same request correctly later; the other failures need a change.
    const code = this.failure()?.code;
    return code === 'INTERNAL_ERROR' || code === UNKNOWN_ERROR
      ? 'Reintentar'
      : 'Crear orden de cobro';
  });

  constructor() {
    const { asset, network, amount } = this.form.controls;
    // Added here because it reads the other controls, which do not exist while the form is built.
    amount.addValidators(rules.amount(() => this.decimals()));

    asset.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (!this.networksOf(value).some((option) => option.network === network.value)) {
        network.reset();
      }
    });
    // After the subscription above, so the amount is checked with the final pair.
    merge(asset.valueChanges, network.valueChanges)
      .pipe(takeUntilDestroyed())
      .subscribe(() => amount.updateValueAndValidity());

    effect(() => {
      const failure = this.failure();
      if (failure) {
        untracked(() => this.showOnFields(failure));
      }
    });
  }

  protected submit(): void {
    // Without catalog, the disabled button already prevents this in a browser (2.6).
    if (!this.ready() || this.submitting()) {
      return;
    }
    this.attempted.set(true);
    const decimals = this.decimals();
    if (this.form.invalid || decimals === null) {
      this.focusFirstInvalid();
      return;
    }
    this.submitted.emit(this.toRequest(decimals));
  }

  protected describedBy(field: Field, error: string | undefined): string | null {
    const ids = [field.hint && `${field.id}-hint`, error && `${field.id}-error`];
    return ids.filter(Boolean).join(' ') || null;
  }

  /** `setErrors` lasts until the field changes, so a corrected field can be sent again. */
  private showOnFields(failure: ApiError): void {
    for (const { field, message } of fieldErrorsOf(failure)) {
      this.fieldOf(field)?.control.setErrors({ message });
    }
    if (this.form.invalid) {
      this.focusFirstInvalid();
    }
  }

  /** The form field of a contract name, such as `payer.email`. */
  private fieldOf(name: string): Field | undefined {
    const control = this.form.get(name);
    return this.fields.find((field) => field.control === control);
  }

  private focusFirstInvalid(): void {
    const field = this.fields.find(({ control }) => control.invalid);
    // After the render, so a screen reader finds the message already linked to the field.
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`#${field?.id}`)?.focus(),
      { injector: this.injector },
    );
  }

  private toRequest(decimals: number): CreatePayinRequest {
    const { payer, description, expiration_minutes, webhook_url, source_wallet_address, ...order } =
      this.form.getRawValue();
    return {
      ...order,
      amount: toMinorUnits(order.amount, decimals).toString(),
      payer: { ...payer, document_type: payer.document_type as DocumentType },
      ...(description.trim() && { description }),
      ...(expiration_minutes.trim() && { expiration_minutes: Number(expiration_minutes) }),
      ...(webhook_url.trim() && { webhook_url }),
      ...(source_wallet_address.trim() && { source_wallet_address }),
    };
  }

  /** Decimals of the selected pair, as the BFF reports them. */
  private decimals(): number | null {
    const { asset, network } = this.form.controls;
    const pair = this.networksOf(asset.value).find((option) => option.network === network.value);
    return pair?.decimals ?? null;
  }

  private networksOf(asset: string) {
    return this.assets().find((option) => option.asset === asset)?.networks ?? [];
  }

  private buildSections(): { legend: string; fields: Field[] }[] {
    const { payer, ...order } = this.form.controls;
    return [
      {
        legend: 'Datos del cobro',
        fields: [
          {
            id: 'client-order-id',
            label: 'Identificador de la orden',
            control: order.client_order_id,
            required: true,
            hint: 'De 1 a 64 letras sin tilde, números, guiones o guiones bajos.',
          },
          {
            id: 'asset',
            label: 'Activo',
            control: order.asset,
            required: true,
            options: this.assetOptions,
            placeholder: 'Selecciona un activo',
          },
          {
            id: 'network',
            label: 'Red',
            control: order.network,
            required: true,
            options: this.networkOptions,
            placeholder: 'Selecciona una red',
          },
          {
            id: 'amount',
            label: 'Monto',
            control: order.amount,
            required: true,
            inputMode: 'decimal',
            hint: 'Usa punto para los decimales y no separes los miles. Por ejemplo, 1250.50.',
          },
          {
            id: 'country-code',
            label: 'Código de país',
            control: order.country_code,
            required: true,
            options: () => COUNTRIES,
            placeholder: 'Selecciona un código de país',
          },
        ],
      },
      {
        legend: 'Datos del pagador',
        fields: [
          {
            id: 'payer-document-type',
            label: 'Tipo de documento',
            control: payer.controls.document_type,
            required: true,
            options: () => DOCUMENT_TYPES,
            placeholder: 'Selecciona un tipo de documento',
          },
          {
            id: 'payer-document-number',
            label: 'Número de documento',
            control: payer.controls.document_number,
            required: true,
          },
          {
            id: 'payer-name',
            label: 'Nombre o razón social',
            control: payer.controls.name,
            required: true,
          },
          {
            id: 'payer-email',
            label: 'Correo electrónico',
            control: payer.controls.email,
            required: true,
            type: 'email',
          },
        ],
      },
      {
        legend: 'Datos opcionales',
        fields: [
          {
            id: 'description',
            label: 'Descripción (opcional)',
            control: order.description,
          },
          {
            id: 'expiration-minutes',
            label: 'Vencimiento en minutos (opcional)',
            control: order.expiration_minutes,
            // Text, because a number input reports "abc" as empty and it would pass as omitted.
            inputMode: 'numeric',
            hint: 'Un número entero de 5 a 1440. Si lo dejas vacío, la orden vence en 30 minutos.',
          },
          {
            id: 'webhook-url',
            label: 'URL de webhook (opcional)',
            control: order.webhook_url,
            type: 'url',
            hint: 'Debe empezar por https://.',
          },
          {
            id: 'source-wallet-address',
            label: 'Wallet de origen (opcional)',
            control: order.source_wallet_address,
            hint: 'Una dirección EVM: 0x y 40 caracteres hexadecimales.',
          },
        ],
      },
    ];
  }
}
