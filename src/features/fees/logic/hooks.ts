/**
 * S-20 / S-20a hooks: the shop's fee schedule versions (live) + actions. Save flow on the screen:
 * validate → `plan(...)` → count > 0 ? "Recalculate N orders?" [Cancel] [Recalculate] → `save(...)`.
 */
import { db } from '@/db/client';
import { useLive } from '@/db/useLive';
import { listFeeSchedules } from '@/db/repos/feeSchedules';

import { todayIso } from '../../shops/logic/common';
import {
  deleteFeeVersion,
  feeFormOf,
  feeVersionRows,
  getFeeVersion,
  newFeeVersionForm,
  planFeeDelete,
  planFeeSave,
  saveFeeVersion,
  shopFeeSummary,
  usDefaultsForm,
  validateFeeForm,
  type FeeForm,
} from './feeService';

/** S-20 list rows ("US standard · from the beginning", "Custom · from Jan 1, 2027"). */
export function useFeeVersions(shopId: number) {
  'use no memo';
  const today = todayIso();
  return useLive(() => feeVersionRows(db, shopId, today), [shopId, today], ['fee_schedules']);
}

/** S-02 "Fee schedule" row subtitle. */
export function useShopFeeSummary(shopId: number | null | undefined) {
  'use no memo';
  const today = todayIso();
  return useLive(() => (shopId == null ? null : shopFeeSummary(db, shopId, today)), [shopId, today], ['fee_schedules']);
}

/** S-20a initial form: a saved version (`versionId`) or "New version from a date" (`from`, default today). */
export function useFeeInitialForm(shopId: number, versionId?: number, from?: string): FeeForm | undefined {
  'use no memo';
  return useLive(
    () => {
      if (versionId === undefined) return newFeeVersionForm(db, shopId, from ?? todayIso());
      const v = listFeeSchedules(db, shopId).find((x) => x.id === versionId);
      return v ? feeFormOf(v) : undefined;
    },
    [shopId, versionId, from],
    [],
  );
}

/** A version by id (S-20a edit route), live. */
export function useFeeVersion(id: number | null | undefined) {
  'use no memo';
  return useLive(() => (id == null ? undefined : getFeeVersion(db, id)), [id], ['fee_schedules']);
}

export const feeActions = {
  validate: (shopId: number, f: FeeForm, versionId?: number) => validateFeeForm(db, shopId, f, versionId),
  /** "Recalculate N orders?" count (0 → save without asking). */
  plan: (shopId: number, f: FeeForm, versionId?: number) => planFeeSave(db, shopId, f, versionId),
  save: (shopId: number, f: FeeForm, versionId?: number) => saveFeeVersion(db, shopId, f, versionId),
  /** "Reset to US defaults (Oct 2026)": new form values; saved with Save. */
  usDefaults: (shopId: number, effectiveFrom: string | null) => usDefaultsForm(db, shopId, effectiveFrom),
  planDelete: (shopId: number, versionId: number) => planFeeDelete(db, shopId, versionId),
  delete: (shopId: number, versionId: number) => deleteFeeVersion(db, shopId, versionId),
};
