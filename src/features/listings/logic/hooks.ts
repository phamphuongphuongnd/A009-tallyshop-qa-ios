/**
 * S-06 / S-07 (Costs) / S-08 / S-09 hooks: live reads + actions on the app database. Rules: ./listingForm.ts,
 * ./listingService.ts, ./unitCostService.ts (tested there). S-08 Save flow on the screen:
 * validate → `plan(...)`; `needsCostChoice` → "Apply the new cost to: (•) Orders from today (○) All orders" →
 * `save(..., costApply)` → `recalculated > 0` → toast "Recalculated 7 orders.".
 */
import { db } from '@/db/client';
import { useLive } from '@/db/useLive';
import { getListing } from '@/db/repos/listings';
import { getShop } from '@/db/repos/shops';
import type { UnitCost } from '@/db/types';
import { files, fileStore } from '@/files';

import { todayIso } from '../../shops/logic/common';
import { costSnapshotOf, listingFormOf, newListingForm, validateListingForm, type CostSnapshot, type ListingForm } from './listingForm';
import {
  archiveListingAction,
  deleteListingAction,
  listingCosts,
  listingDeleteInfo,
  listingRows,
  planListingSave,
  saveListingWithPhoto,
  undoArchiveListing,
  type CostApply,
} from './listingService';
import { addCostRow, deleteCostRow, undoDeleteCostRow, unitCostRows, type CostRowForm } from './unitCostService';

/** S-06 rows for the shops on screen (profit columns: 2C joins `listingsInPeriod` by listing id). */
export function useListingRows(shopIds: number[], archived = false) {
  'use no memo';
  const key = shopIds.join(',');
  return useLive(() => listingRows(db, { shopIds, archived }), [key, archived], ['listings', 'shops']);
}

export function useListing(id: number | null | undefined) {
  'use no memo';
  return useLive(() => (id == null ? undefined : getListing(db, id)), [id], ['listings']);
}

/** S-07 Costs section ("$11.50 since Nov 1, 2026", variations, "Default label $7.40 est.", "Labor 20 min"). */
export function useListingCosts(id: number) {
  'use no memo';
  const today = todayIso();
  return useLive(() => listingCosts(db, id, today), [id, today], ['listings', 'variations', 'unit_costs', 'shops']);
}

/** S-08 initial form (new when `id` is absent) + whether the shop shows "Labor minutes per unit". Read once per id. */
export function useListingInitialForm(shopId: number, id?: number): { form: ListingForm; showLabor: boolean } | undefined {
  'use no memo';
  return useLive(
    () => {
      const showLabor = !!getShop(db, shopId)?.laborOn;
      if (id === undefined) return { form: newListingForm(), showLabor };
      const l = getListing(db, id);
      return l ? { form: listingFormOf(db, l, todayIso()), showLabor } : undefined;
    },
    [shopId, id],
    [],
  );
}

/**
 * The listing's cost fields as the database has them now (S-08 watches it: when S-09 saves a row while the editor is
 * open, untouched cost fields follow — B-32). JSON key changes only when a cost changes.
 */
export function useListingCostSnapshot(id: number | undefined): CostSnapshot | undefined {
  'use no memo';
  const today = todayIso();
  return useLive(
    () => {
      if (id === undefined) return undefined;
      const l = getListing(db, id);
      return l ? costSnapshotOf(listingFormOf(db, l, today)) : undefined;
    },
    [id, today],
    ['unit_costs', 'variations', 'listings'],
  );
}

/** S-08 "Delete" state: enabled only without orders, else "Archive instead — this listing has 7 orders.". */
export function useListingDeleteInfo(id: number) {
  'use no memo';
  return useLive(() => listingDeleteInfo(db, id), [id], ['listings', 'order_items']);
}

/** S-09 rows. */
export function useUnitCostRows(listingId: number) {
  'use no memo';
  return useLive(() => unitCostRows(db, listingId), [listingId], ['unit_costs', 'variations']);
}

export const listingActions = {
  validate: (shopId: number, f: ListingForm, id?: number) => validateListingForm(db, f, { shopId, id }),
  /** `baseline` = the form when opened / last re-based (B-32: a cost counts as changed only if its field was edited). */
  plan: (id: number, f: ListingForm, baseline?: ListingForm) => planListingSave(db, id, f, todayIso(), baseline),
  /** New (`id` undefined) or edit; photo applied after the rows. */
  save: (shopId: number, f: ListingForm, o: { id?: number; costApply?: CostApply; baseline?: ListingForm } = {}) =>
    saveListingWithPhoto(db, files, f, { shopId, id: o.id, costApply: o.costApply, baseline: o.baseline, today: todayIso() }),
  archive: (id: number) => archiveListingAction(db, id),
  undoArchive: (id: number) => undoArchiveListing(db, id),
  unarchive: (id: number) => undoArchiveListing(db, id),
  delete: (id: number) => deleteListingAction(db, fileStore, id),
  addCost: (listingId: number, f: CostRowForm) => addCostRow(db, listingId, f),
  deleteCost: (id: number) => deleteCostRow(db, id),
  undoDeleteCost: (row: UnitCost) => undoDeleteCostRow(db, row),
};
