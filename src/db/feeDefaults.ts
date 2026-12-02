import { US_STANDARD } from '@/engine/feeSchedule';

import type { NewFeeSchedule } from './types';

/**
 * product.md §3.2 — "US standard (Etsy policy updated Oct 5, 2026)". The fee numbers live once, in the engine
 * (`US_STANDARD`); every shop gets a copy as its "From the beginning" version and can edit it (S-20 "Reset to US defaults").
 */
export const US_STANDARD_LABEL = US_STANDARD.label;
export const OFFSITE_UNDER_10K_BP = 1500;
export const OFFSITE_10K_PLUS_BP = 1200;

const { label: _label, offsiteBp: _offsiteBp, ...feesWithoutShopRate } = US_STANDARD;
export const US_STANDARD_FEES = feesWithoutShopRate;

/** The editable fee values of one version (no shop, no date). */
export type FeeValues = Omit<NewFeeSchedule, 'id' | 'shopId' | 'effectiveFrom'>;

/** US standard with the shop's Offsite Ads rate (an opted-out shop keeps 15 %: its orders can't be flagged anyway). */
export function usStandardFees(offsiteBp: number = OFFSITE_UNDER_10K_BP): Required<FeeValues> {
  return { ...US_STANDARD_FEES, offsiteBp, label: US_STANDARD_LABEL };
}
