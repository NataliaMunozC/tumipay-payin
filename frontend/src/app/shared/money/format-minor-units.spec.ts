import { formatMinorUnits, toPlainAmount } from './format-minor-units';

// Beyond Number.MAX_SAFE_INTEGER: a conversion through number changes the last digits.
const HUGE = 1234567123456789012345678n;

describe('formatMinorUnits', () => {
  it('[3.5] formats 1250500000 with 6 decimals as 1,250.50 by default and 1.250,50 in es-CO', () => {
    expect(formatMinorUnits(1250500000n, 6)).toBe('1,250.50');
    expect(formatMinorUnits(1250500000n, 6, 'es-CO')).toBe('1.250,50');
  });

  it.each([
    [125000000n, 6, '125.00'],
    [125500000n, 6, '125.50'],
    [125501000n, 6, '125.501'],
    [1n, 6, '0.000001'],
    [100000n, 6, '0.10'],
    [1n, 7, '0.0000001'],
    [11234567n, 7, '1.1234567'],
    [1n, 18, '0.000000000000000001'],
    [1000000000000000000n, 18, '1.00'],
  ])(
    '[3.6] keeps every significant decimal and at least two: %s with %i is %s',
    (amount, decimals, expected) => {
      expect(formatMinorUnits(amount, decimals)).toBe(expected);
    },
  );

  it('[3.6] formats 18 decimals beyond the safe range of number, digit by digit', () => {
    expect(formatMinorUnits(HUGE, 18)).toBe('1,234,567.123456789012345678');
    expect(formatMinorUnits(HUGE, 18, 'es-CO')).toBe('1.234.567,123456789012345678');
  });

  it('[3.6] keeps an integer part beyond the safe range of number', () => {
    expect(formatMinorUnits(9007199254740993000001n, 6)).toBe('9,007,199,254,740,993.000001');
  });
});

describe('toPlainAmount', () => {
  it.each([
    [1250500000n, 6, '1250.50'],
    [1n, 7, '0.0000001'],
    [HUGE, 18, '1234567.123456789012345678'],
  ])(
    '[3.7] uses a decimal point and no thousands separators: %s with %i is %s',
    (amount, decimals, expected) => {
      expect(toPlainAmount(amount, decimals)).toBe(expected);
    },
  );
});
