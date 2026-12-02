/** Fee schedules (product.md §3.2): defaults and "the version in force on the order date". */
import type { FeeSchedule, Id, IsoDate, Shop } from './types';

export const OFFSITE_BP_UNDER_10K = 1500;
export const OFFSITE_BP_OVER_10K = 1200;

/** "US standard (Etsy policy updated Oct 5, 2026)" — the only fee numbers written in code. */
export const US_STANDARD = {
  label: 'US standard',
  txnBp: 650,
  procBp: 300,
  procFixedCents: 25,
  renewalCents: 20,
  renewalOn: true,
  offsiteBp: OFFSITE_BP_UNDER_10K,
  offsiteCapCents: 10_000,
  refundTxn: true,
  refundProc: true,
  refundOffsite: true,
} as const;

/** The first schedule of a new shop ("From the beginning"), or "Reset to US defaults" from a date. */
export function defaultFeeSchedule(
  shop: Pick<Shop, 'id' | 'offsiteBp'>,
  id: Id,
  effectiveFrom: IsoDate | null = null,
): FeeSchedule {
  return { ...US_STANDARD, id, shopId: shop.id, effectiveFrom, offsiteBp: shop.offsiteBp };
}

/** Schedules of one shop sorted oldest first (null = from the beginning goes first). */
export function sortSchedules(schedules: readonly FeeSchedule[]): FeeSchedule[] {
  return [...schedules].sort((a, b) => {
    const fa = a.effectiveFrom ?? '';
    const fb = b.effectiveFrom ?? '';
    return fa < fb ? -1 : fa > fb ? 1 : 0;
  });
}

/**
 * The schedule with the latest effective date ≤ orderDate. `sorted` must come from sortSchedules (one shop).
 * If every version starts after the order (should not happen: the first is "From the beginning"), the oldest is used.
 */
export function pickFeeSchedule(sorted: readonly FeeSchedule[], orderDate: IsoDate): FeeSchedule | undefined {
  let found: FeeSchedule | undefined;
  for (const s of sorted) {
    if (s.effectiveFrom === null || s.effectiveFrom <= orderDate) found = s;
    else break;
  }
  return found ?? sorted[0];
}
