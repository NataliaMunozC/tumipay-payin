import { ErrorCode } from '../data-access/api/models/error-code';
import { FieldErrorCode } from '../data-access/api/models/field-error-code';

const GENERIC_MESSAGE = 'Ocurrió un error inesperado. Intenta de nuevo.';

// A `Record` over the generated types: a new contract code without a message fails typecheck.
const ERROR_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Revisa los datos ingresados.',
  UNAUTHENTICATED: 'Tu sesión terminó. Vuelve a iniciar sesión.',
  CSRF_INVALID: 'Recarga la página e intenta de nuevo.',
  IDEMPOTENCY_KEY_REUSED: 'Revisa los datos y vuelve a enviar.',
  DUPLICATE_CLIENT_ORDER_ID: 'Ya existe una orden con este identificador.',
  PAYIN_NOT_FOUND: 'Este enlace no es válido.',
  INVALID_TRANSITION: 'La orden ya no permite esta operación.',
  INTERNAL_ERROR: GENERIC_MESSAGE,
};

const FIELD_ERROR_MESSAGES: Record<FieldErrorCode, string> = {
  REQUIRED: 'Este campo es obligatorio.',
  NOT_POSITIVE: 'El valor debe ser mayor que cero.',
  INVALID_FORMAT: 'El formato no es válido.',
  TOO_MANY_DECIMALS: 'Tiene más decimales de los permitidos.',
  OUT_OF_RANGE: 'El valor está fuera del rango permitido.',
  UNSUPPORTED_VALUE: 'Esta opción no está disponible.',
};

/** The BFF may send codes that this version of the application does not know. */
function messageOf(messages: Record<string, string>, code: string): string {
  return Object.hasOwn(messages, code) ? messages[code] : GENERIC_MESSAGE;
}

export function errorMessage(code: string): string {
  return messageOf(ERROR_MESSAGES, code);
}

export function fieldErrorMessage(code: string): string {
  return messageOf(FIELD_ERROR_MESSAGES, code);
}
