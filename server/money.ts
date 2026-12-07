/**
 * Decimal-safe monetary utilities.
 * All monetary amounts are stored and calculated strictly in integer minor units (cents).
 * Floating-point arithmetic is never used for monetary values.
 */

const DECIMAL_MONEY_REGEX = /^\d+(?:\.\d{1,2})?$/;

export function parseDecimalToCents(raw: string | number): number {
  const str = typeof raw === 'number' ? raw.toFixed(2) : String(raw).trim();
  if (!DECIMAL_MONEY_REGEX.test(str)) {
    throw new Error('Invalid monetary amount. Use a positive decimal with up to 2 decimal places.');
  }

  const [wholePart, fracPart = ''] = str.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);

  const whole = Number.parseInt(wholePart, 10);
  const cents = Number.parseInt(paddedFrac, 10);
  const total = whole * 100 + cents;

  if (!Number.isSafeInteger(total) || total <= 0) {
    throw new Error('Amount must be greater than $0.00 and within safe ledger limits.');
  }

  // Max single transaction cap: $1,000,000.00 (100,000,000 cents)
  if (total > 100_000_000) {
    throw new Error('Single transaction exceeds the $1,000,000.00 sandbox limit.');
  }

  return total;
}

export function addCents(a: number, b: number): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
    throw new Error('Ledger arithmetic invariant violation: non-integer cents.');
  }
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) {
    throw new Error('Ledger arithmetic overflow.');
  }
  return sum;
}

export function subtractCents(a: number, b: number): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
    throw new Error('Ledger arithmetic invariant violation: non-integer cents.');
  }
  const diff = a - b;
  if (!Number.isSafeInteger(diff) || diff < 0) {
    throw new Error('Insufficient funds for this transaction.');
  }
  return diff;
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}$${dollars.toLocaleString('en-US')}.${String(rem).padStart(2, '0')}`;
}

export function centsToDecimalString(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${dollars}.${String(rem).padStart(2, '0')}`;
}
