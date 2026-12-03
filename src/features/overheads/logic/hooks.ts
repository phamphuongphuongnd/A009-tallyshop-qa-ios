/** S-19 / S-19a hooks: months list (live) + actions. Rules: ./overheadService.ts (tested there). */
import { db } from '@/db/client';
import { useLive } from '@/db/useLive';
import { listOverheads } from '@/db/repos/entries';
import type { Overhead } from '@/db/types';

import { thisMonth } from '../../shops/logic/common';
import { deleteOverheadAction, newOverheadForm, overheadFormOf, overheadMonths, saveOverhead, undoDeleteOverhead, type OverheadForm } from './overheadService';

/** "Nov 2026 · $96.00" groups up to this month (or a later one-off). Empty → "No overheads". */
export function useOverheadMonths(shopId: number) {
  'use no memo';
  const through = thisMonth();
  return useLive(() => overheadMonths(db, shopId, through), [shopId, through], ['overheads']);
}

/** S-19a initial form: new (in `month`, default this month) or a saved row. */
export function useOverheadInitialForm(shopId: number, id?: number, month?: string): OverheadForm | undefined {
  'use no memo';
  return useLive(
    () => {
      if (id === undefined) return newOverheadForm(month ?? thisMonth());
      const o = listOverheads(db, { shopIds: [shopId] }).find((x) => x.id === id);
      return o ? overheadFormOf(o) : undefined;
    },
    [shopId, id, month],
    [],
  );
}

/** Shop of an overhead row (S-19a edit route); null when it no longer exists. */
export function useOverheadShop(id: number | undefined): number | null | undefined {
  'use no memo';
  return useLive(() => (id === undefined ? undefined : (listOverheads(db).find((o) => o.id === id)?.shopId ?? null)), [id], ['overheads']);
}

export const overheadActions = {
  /** `viewedMonth` = the month header the row was opened from (ends a series there when "Repeats monthly" goes off). */
  save: (shopId: number, f: OverheadForm, o: { id?: number; viewedMonth?: string } = {}) => saveOverhead(db, shopId, f, o),
  delete: (id: number) => deleteOverheadAction(db, id),
  undoDelete: (row: Overhead) => undoDeleteOverhead(db, row),
};
