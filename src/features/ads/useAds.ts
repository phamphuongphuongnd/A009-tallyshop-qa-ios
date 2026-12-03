/**
 * S-15 (`useAdsView`) and S-16 (`useAdEditor`) hooks. 'use no memo' (fact react-compiler-use-no-memo).
 */
import { useState } from 'react';

import { db } from '@/db/client';
import { getSetting, updateSettings } from '@/db/repos/settings';
import type { AdEntry as DbAdEntry } from '@/db/types';
import { useLive } from '@/db/useLive';
import { memoForModel } from '@/state/engineCache';
import { useEngineModelFor, usePeriodView } from '@/state/useShopAndPeriod';

import {
  adDraftTotals,
  adDraftWarnings,
  deleteAdEntries,
  restoreAdEntries,
  saveAdDraft,
  splitPreview,
  validateAdDraft,
  type AdDraft,
  type OverlapWarning,
  type SaveResult,
} from './adDraft';
import { buildAdsView } from './adsView';

export function useAdsView() {
  'use no memo';
  const { model, view, sp } = usePeriodView();
  const helpSeen = useLive(() => getSetting(db, 'adsHelpSeen'), [], ['settings']);
  return {
    vm: memoForModel(model, ['ads', sp.shopIds.join(','), sp.period.from, sp.period.to, sp.today, sp.isAll, helpSeen].join('|'), () =>
      buildAdsView(model, view, { today: sp.today, showShop: sp.isAll, shops: sp.shops, helpSeen }),
    ),
    sp,
    closeHelp: () => updateSettings(db, { adsHelpSeen: true }),
    /** Swipe delete a group; keep the rows for the Undo snackbar. */
    deleteGroup: (ids: readonly number[]): DbAdEntry[] => deleteAdEntries(db, ids),
    undoDelete: (rows: readonly DbAdEntry[]) => restoreAdEntries(db, rows),
  };
}

export type SaveOutcome = { status: 'invalid' } | { status: 'overlap'; overlaps: OverlapWarning[] } | { status: 'saved'; result: SaveResult };

/**
 * S-16 form state. `save()` → 'invalid' (show errors) · 'overlap' (show "Save anyway" / "Change dates") · 'saved'.
 * `save({ ignoreOverlap: true })` after "Save anyway".
 */
export function useAdEditor(initial: () => AdDraft) {
  'use no memo';
  const [draft, setDraft] = useState(initial);
  const { model } = useEngineModelFor([draft.shopId]);
  const errors = validateAdDraft(draft);
  const warnings = adDraftWarnings(model, draft);
  const save = (opts: { ignoreOverlap?: boolean } = {}): SaveOutcome => {
    if (!errors.ok) return { status: 'invalid' };
    if (warnings.overlaps.length > 0 && !opts.ignoreOverlap) return { status: 'overlap', overlaps: warnings.overlaps };
    return { status: 'saved', result: saveAdDraft(db, draft) };
  };
  return {
    draft,
    setDraft,
    errors,
    warnings,
    preview: draft.mode === 'wholeShop' ? splitPreview(model, draft) : null,
    totals: adDraftTotals(draft),
    save,
  };
}
