export const DEFAULT_LOCALE = 'es-419';

const MIN_VISIBLE_DECIMALS = 2;

/**
 * Splits an amount into its integer part and its decimals, without trailing zeros beyond the second
 * decimal. Amounts are positive, as in the contract.
 */
function split(amount: bigint, decimals: number): { integer: bigint; fraction: string } {
  const scale = 10n ** BigInt(decimals);
  const fraction = (amount % scale)
    .toString()
    // Restores the zeros on the left: 1n with 6 decimals is "000001".
    .padStart(decimals, '0')
    .replace(/0+$/, '')
    .padEnd(MIN_VISIBLE_DECIMALS, '0');
  return { integer: amount / scale, fraction };
}

/** The decimal separator of the locale, read from a formatted zero and never from an amount. */
function decimalSeparator(locale: string): string {
  const parts = new Intl.NumberFormat(locale, { minimumFractionDigits: 1 }).formatToParts(0n);
  return parts.find(({ type }) => type === 'decimal')?.value ?? '.';
}

/** Formats an amount to be read: "1,250.50". It never converts the amount to `number`. */
export function formatMinorUnits(
  amount: bigint,
  decimals: number,
  locale: string = DEFAULT_LOCALE,
): string {
  const { integer, fraction } = split(amount, decimals);
  return `${new Intl.NumberFormat(locale).format(integer)}${decimalSeparator(locale)}${fraction}`;
}

/** Formats an amount to be pasted in a wallet: "1250.50" in any locale. */
export function toPlainAmount(amount: bigint, decimals: number): string {
  const { integer, fraction } = split(amount, decimals);
  return `${integer}.${fraction}`;
}
