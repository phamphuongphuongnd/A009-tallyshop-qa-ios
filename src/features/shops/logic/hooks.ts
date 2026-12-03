/**
 * S-02 / S-02a / S-03 hooks: live reads (`useLive`, re-run when their tables are written) + actions bound to the app
 * database. Rules live in ./shopService.ts and ./switcher.ts (tested there). Every hook that queries through a
 * closure opts out of React Compiler (fact react-compiler-use-no-memo).
 */
import { db } from '@/db/client';
import { useLive } from '@/db/useLive';
import { getShop, listShops } from '@/db/repos/shops';
import { fileStore } from '@/files';
import { useEngineModel } from '@/state';

import { todayIso } from './common';
import {
  archiveShopAction,
  deleteShopConfirmed,
  newShopForm,
  reorderShopsAction,
  saveShop,
  shopDeleteInfo,
  shopFormOf,
  unarchiveShopAction,
  undoArchiveShop,
  type ArchiveUndo,
  type ShopForm,
  validateShopForm,
} from './shopService';
import { switcherData, type SwitcherData } from './switcher';

/** Active shops in switcher order (S-02a also wants the archived ones). */
export function useShops(opts: { includeArchived?: boolean } = {}) {
  'use no memo';
  const includeArchived = !!opts.includeArchived;
  return useLive(() => listShops(db, { includeArchived }), [includeArchived], ['shops']);
}

export function useShop(id: number | null | undefined) {
  'use no memo';
  return useLive(() => (id == null ? undefined : getShop(db, id)), [id], ['shops']);
}

/** S-02 initial form: new (`id` absent) or the saved shop. Read once per id — the screen keeps its own draft. */
export function useShopInitialForm(id: number | null | undefined): ShopForm | undefined {
  'use no memo';
  return useLive(
    () => {
      if (id == null) return newShopForm(db, todayIso());
      const s = getShop(db, id);
      return s ? shopFormOf(s) : undefined;
    },
    [id],
    [],
  );
}

/** S-02 delete dialog counts ("… its 214 orders, 12 listings, ads and deposits?") and whether delete is allowed. */
export function useShopDeleteInfo(id: number) {
  'use no memo';
  return useLive(() => shopDeleteInfo(db, id), [id], ['shops', 'orders', 'listings', 'ad_entries', 'deposits']);
}

/**
 * S-03 rows with each shop's Net profit for the app's period, on the shared engine model of every shop (2C's cache),
 * with the shop on screen ticked. Pick a row with `useShopAndPeriod().setShop(id | 'all')`.
 */
export function useShopSwitcher(): SwitcherData {
  'use no memo';
  const { model, sp } = useEngineModel('all');
  return switcherData(model, sp.shops, sp.period, sp.selection);
}

/** S-02 / S-02a actions on the app database. Each returns a `Result` with field errors, or the value for Undo. */
export const shopActions = {
  validate: (f: ShopForm, id?: number) => validateShopForm(db, f, id),
  save: (f: ShopForm, id?: number) => saveShop(db, f, { id, today: todayIso() }),
  archive: (id: number) => archiveShopAction(db, id),
  undoArchive: (u: ArchiveUndo) => undoArchiveShop(db, u),
  unarchive: (id: number) => unarchiveShopAction(db, id),
  reorder: (activeIds: number[]) => reorderShopsAction(db, activeIds),
  delete: (id: number, typedName: string) => deleteShopConfirmed(db, fileStore, id, typedName),
};
