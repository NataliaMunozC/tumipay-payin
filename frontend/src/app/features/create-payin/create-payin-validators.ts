import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { FieldErrorCode } from '../../data-access/api/models/field-error-code';
import { AmountError, toMinorUnits } from '../../shared/money/to-minor-units';

// The BFF repeats every rule and has the last word (5.2). Each error is `{ code }`, with the codes
// of the contract, so browser and BFF errors share their messages.

const MIN_EXPIRATION_MINUTES = 5;
const MAX_EXPIRATION_MINUTES = 1440;

const isBlank = (value: string) => value.trim() === '';

function rule(check: (value: string) => FieldErrorCode | null): ValidatorFn {
  return ({ value }: AbstractControl<string>): ValidationErrors | null => {
    const code = check(value);
    return code && { code };
  };
}

/** An empty value passes: `required` decides whether the field can be empty. */
function format(isValid: (value: string) => boolean): ValidatorFn {
  return rule((value) => (isBlank(value) || isValid(value) ? null : 'INVALID_FORMAT'));
}

/** Unlike `Validators.required`, it also rejects a value made only of spaces, as the BFF does. */
export const required = rule((value) => (isBlank(value) ? 'REQUIRED' : null));

export const clientOrderId = format((value) => /^[A-Za-z0-9_-]{1,64}$/.test(value));

export const email = format((value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value));

/** `URL` alone accepts `https:example.com` and spaces, which the BFF rejects. */
export const httpsUrl = format((value) => /^https:\/\/\S+$/i.test(value) && URL.canParse(value));

export const evmAddress = format((value) => /^0x[0-9a-fA-F]{40}$/.test(value));

export const expirationMinutes = rule((value) => {
  if (isBlank(value)) {
    return null;
  }
  if (!/^-?\d+$/.test(value)) {
    return 'INVALID_FORMAT';
  }
  const minutes = Number(value);
  return minutes < MIN_EXPIRATION_MINUTES || minutes > MAX_EXPIRATION_MINUTES
    ? 'OUT_OF_RANGE'
    : null;
});

/** `decimals` returns null until an asset and a network are selected: there is no limit to check. */
export function amount(decimals: () => number | null): ValidatorFn {
  return rule((value) => {
    const limit = decimals();
    if (limit === null) {
      return null;
    }
    try {
      toMinorUnits(value, limit);
      return null;
    } catch (error) {
      if (error instanceof AmountError) {
        return error.code;
      }
      throw error;
    }
  });
}
