/**
 * Formatting helpers for Karobar X.
 *
 * Frontend Rule 2: The UI NEVER computes prices, totals, or balances.
 * Only formatting integer paisa to PKR display strings and converting
 * editable quantities to integer milli-units before sending are allowed here.
 */

export function formatPkr(paisa) {
  if (paisa === null || paisa === undefined || Number.isNaN(Number(paisa))) {
    return 'Rs 0';
  }
  const intPaisa = Math.trunc(Number(paisa));
  const negative = intPaisa < 0;
  const absPaisa = Math.abs(intPaisa);
  const rupees = Math.floor(absPaisa / 100);
  const rem = absPaisa % 100;
  const formattedRupees = rupees.toLocaleString('en-PK');
  const sign = negative ? '-' : '';
  if (rem === 0) {
    return `${sign}Rs ${formattedRupees}`;
  }
  return `${sign}Rs ${formattedRupees}.${String(rem).padStart(2, '0')}`;
}

export function formatMilli(milli) {
  if (milli === null || milli === undefined) return '0';
  const val = Number(milli) / 1000;
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(3)));
}

export function quantityToMilli(quantity) {
  const num = Number(quantity);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 1000);
}

export function rupeesInputToPaisa(rupeesStr) {
  const cleaned = String(rupeesStr ?? '').trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function formatDateTime(isoString) {
  if (!isoString) return '-';
  try {
    return new Intl.DateTimeFormat('en-PK', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Karachi',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

export function createIdempotencyKey(prefix = 'kx') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
