/**
 * Shared bits of group 2A's logic (shops, fees, listings, overheads): field errors that map to `listings:errors.*`,
 * local dates, short date / month labels. No React, no database.
 */

import { todayIso } from '@/state/today';

/** Every validation / rule message of group 2A. Text: `listings:errors.<code>` (src/i18n/en/listings.json). */
export const ERROR_CODES = [
  'shopNameRequired',
  'shopNameTooLong',
  'shopNameTaken',
  'lastShop',
  'lastActiveShop',
  'deleteNameMismatch',
  'dateInvalid',
  'monthInvalid',
  'amountRequired',
  'amountNegative',
  'unitCostZero',
  'needsCostAndLabel',
  'percentRange',
  'hourlyRateRequired',
  'listingNameRequired',
  'listingNameTooLong',
  'etsyIdDigits',
  'etsyIdTaken',
  'unitCostRequired',
  'laborMinutesInvalid',
  'variationNameRequired',
  'variationNameTaken',
  'variationHasOrders',
  'listingHasOrders',
  'costApplyRequired',
  'baseCostRow',
  'feeDateRequired',
  'feeDateTaken',
  'baseFeeVersion',
  'overheadNameRequired',
  'overheadNameTooLong',
  'notFound',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface FieldError {
  code: ErrorCode;
  /** Interpolation for the message, e.g. `{ count: 7 }` → "Archive instead — this listing has 7 orders." */
  params?: Record<string, string | number>;
}

/** Field → first error. Empty object = valid. */
export type FieldErrors<F extends string> = Partial<Record<F, FieldError>>;

export const errorKey = (code: ErrorCode) => `listings:errors.${code}` as const;

export const hasErrors = (e: object) => Object.keys(e).length > 0;

/** Result of a save / action: ok with a value, or field errors (shown under the fields) / one rule error. */
export type Result<T> = { ok: true; value: T } | { ok: false; errors: Partial<Record<string, FieldError>> };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = <T = never>(errors: Partial<Record<string, FieldError>>): Result<T> => ({ ok: false, errors });

/** The device's local date 'YYYY-MM-DD' (§3.1) — the app's one helper, from 2C's `@/state`. */
export { todayIso };

/** The device's local month 'YYYY-MM'. */
export const thisMonth = (now: Date = new Date()) => todayIso(now).slice(0, 7);

/** ISO timestamp for `archived_at`. */
export const nowStamp = (now: Date = new Date()) => now.toISOString();

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isValidIsoDate(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidMonth(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}$/.test(s)) return false;
  const m = Number(s.slice(5, 7));
  return m >= 1 && m <= 12;
}

/** '2026-11-01' → "Nov 1, 2026" (S-09 "from Nov 1, 2026", S-20 "from Jan 1, 2027"). */
export function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** '2026-11' → "Nov 2026" (S-19 month headers). */
export function formatMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** 'YYYY-MM' + n months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}

/** Trimmed, inner spaces collapsed (names are saved like this). */
export const cleanText = (s: string) => s.trim().replace(/\s+/g, ' ');

/** Money field value: integer cents or null (empty field). The UI kit's money input gives cents. */
export type CentsField = number | null;

/** Shallow compare of two plain form objects (arrays / nested objects by JSON). For "Discard changes?". */
export function sameForm(a: object, b: object): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
