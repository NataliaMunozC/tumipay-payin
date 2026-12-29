import { FieldErrorCode } from '../../data-access/api/models/field-error-code';

export type AmountErrorCode = Extract<
  FieldErrorCode,
  'REQUIRED' | 'INVALID_FORMAT' | 'TOO_MANY_DECIMALS' | 'NOT_POSITIVE'
>;

export class AmountError extends Error {
  constructor(readonly code: AmountErrorCode) {
    super(`Invalid amount: ${code}`);
    this.name = 'AmountError';
  }
}

/** Sign, integer part and decimals. No exponent, comma, spaces or missing digits around the point. */
const AMOUNT = /^(-?)(\d+)(?:\.(\d+))?$/;

/**
 * Converts a typed amount to minor units, or throws `AmountError`. It works only on text and
 * `bigint`, because `number` loses digits. Extra decimals are rejected, never rounded.
 */
export function toMinorUnits(input: string, decimals: number): bigint {
  if (input.trim() === '') {
    throw new AmountError('REQUIRED');
  }
  const match = AMOUNT.exec(input);
  if (!match) {
    throw new AmountError('INVALID_FORMAT');
  }
  const [, sign, integer, fraction = ''] = match;
  if (sign) {
    throw new AmountError('NOT_POSITIVE');
  }
  if (fraction.length > decimals) {
    throw new AmountError('TOO_MANY_DECIMALS');
  }
  // "125.50" with 6 decimals becomes "125" + "500000".
  const amount = BigInt(integer + fraction.padEnd(decimals, '0'));
  if (amount === 0n) {
    throw new AmountError('NOT_POSITIVE');
  }
  return amount;
}
