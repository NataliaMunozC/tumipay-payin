import { AmountError, toMinorUnits } from './to-minor-units';

function errorCode(input: string, decimals: number): string {
  try {
    return `accepted as ${toMinorUnits(input, decimals)}`;
  } catch (error) {
    if (error instanceof AmountError) {
      return error.code;
    }
    throw error;
  }
}

describe('toMinorUnits', () => {
  it.each([
    ['125.50', 6, 125500000n],
    ['0.000001', 6, 1n],
    ['1.100000', 6, 1100000n],
    ['0.0000001', 7, 1n],
    ['1.1234567', 7, 11234567n],
    ['1', 18, 1000000000000000000n],
    ['0.000000000000000001', 18, 1n],
    // Beyond Number.MAX_SAFE_INTEGER: a conversion through number changes the last digits.
    ['1234567.123456789012345678', 18, 1234567123456789012345678n],
  ])('[3.1] converts exactly with 6, 7 and 18 decimals: "%s" with %i', (input, decimals, expected) => {
    expect(toMinorUnits(input, decimals)).toBe(expected);
  });

  it.each([
    ['1.1234567', 6],
    ['1.1000000', 6],
    ['0.0000001', 6],
    ['1.12345678', 7],
    ['1.1234567890123456789', 18],
  ])('[3.2] rejects more decimals than allowed: "%s" with %i', (input, decimals) => {
    expect(errorCode(input, decimals)).toBe('TOO_MANY_DECIMALS');
  });

  it.each([
    ['', 'REQUIRED'],
    ['   ', 'REQUIRED'],
    ['0', 'NOT_POSITIVE'],
    ['0.000000', 'NOT_POSITIVE'],
    ['-5', 'NOT_POSITIVE'],
    ['-0.5', 'NOT_POSITIVE'],
    ['1e6', 'INVALID_FORMAT'],
    ['1E-6', 'INVALID_FORMAT'],
    ['1,5', 'INVALID_FORMAT'],
    ['1,250.50', 'INVALID_FORMAT'],
    ['abc', 'INVALID_FORMAT'],
    ['0x10', 'INVALID_FORMAT'],
    ['1.2.3', 'INVALID_FORMAT'],
    ['.5', 'INVALID_FORMAT'],
    ['5.', 'INVALID_FORMAT'],
    ['+5', 'INVALID_FORMAT'],
    [' 5', 'INVALID_FORMAT'],
    ['5\n', 'INVALID_FORMAT'],
  ])('[3.3] rejects empty, zero, negative, exponential and comma amounts: %j is %s', (input, code) => {
    expect(errorCode(input, 6)).toBe(code);
  });
});
