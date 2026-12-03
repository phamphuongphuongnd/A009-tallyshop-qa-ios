/** S-04 hook: `const { vm, sp, dismiss } = useOverview()`. 'use no memo' (fact react-compiler-use-no-memo). */
import { useBackupReminder } from '@/backup/reminder';
import { db } from '@/db/client';
import { listImports } from '@/db/repos/entries';
import type { AppDb } from '@/db/types';
import { useLive } from '@/db/useLive';
import { readDismissedCards, saveDismissedCards } from '@/state/shopAndPeriodStore';
import { todayIso } from '@/state/today';
import { useEffect } from 'react';

import { periodPreset, previousPeriod, type AllShopsPeriodResult, type EngineModel } from '@/engine';
import { cachedPeriodView, memoForModel } from '@/state/engineCache';
import { cancelIdleTasks, replaceIdleTasks } from '@/state/idleQueue';
import { sharedThroughMonth } from '@/state/shopAndPeriod';
import { COMMON_PRESETS, usePeriodView, type ShopAndPeriod } from '@/state/useShopAndPeriod';

import { DEFAULT_TABLE_OPTS, listingTableFor } from '../profit/useProfit';

import { buildOverview, dismissCard, type OverviewView, type ReminderKind } from './overview';

/** Latest CSV import of the shops (imports.at), null when never imported. */
export function lastImportAt(database: AppDb, shopIds: readonly number[]): string | null {
  let best: string | null = null;
  for (const id of shopIds) {
    const at = listImports(database, id)[0]?.at ?? null;
    if (at && (!best || at > best)) best = at;
  }
  return best;
}

/** "✕" on a reminder card: hidden for 7 days. */
export function dismissReminder(database: AppDb, id: ReminderKind, today = todayIso()): void {
  saveDismissedCards(database, dismissCard(readDismissedCards(database), id, today));
}

type OverviewExtras = { dismissed: Record<string, string>; lastImport: string | null; backupCard: { daysAgo: number | null } | null };
type OverviewScope = Pick<ShopAndPeriod, 'shopIds' | 'period' | 'previous' | 'today' | 'isAll' | 'shops'>;

/** S-04 view-model for (model, shops, period, cards state), memoised per model — used on screen and by the warm-up. */
function overviewFor(model: EngineModel, view: AllShopsPeriodResult, sp: OverviewScope, x: OverviewExtras): OverviewView {
  const memoKey = ['ov', sp.shopIds.join(','), sp.period.from, sp.period.to, sp.today, sp.isAll, JSON.stringify(x.dismissed), x.lastImport, x.backupCard?.daysAgo ?? 'none'].join('|');
  return memoForModel(model, memoKey, () =>
    buildOverview(model, view, { today: sp.today, previous: sp.previous, isAll: sp.isAll, shops: sp.shops, dismissed: x.dismissed, lastImportAt: x.lastImport, backup: x.backupCard }),
  );
}

export function useOverview() {
  'use no memo';
  const { model, view, sp } = usePeriodView();
  const dismissed = useLive(() => readDismissedCards(db), [], ['settings']);
  const key = sp.shopIds.join(',');
  const lastImport = useLive(() => lastImportAt(db, sp.shopIds), [key], ['imports']);
  const backup = useBackupReminder();
  // 2E's rule (last backup > 30 days, or 30 days after the first real shop when never backed up; its own snooze).
  const backupCard = backup.show ? { daysAgo: backup.days } : null;
  const extras: OverviewExtras = { dismissed, lastImport, backupCard };
  const vm = overviewFor(model, view, sp, extras);
  useWarmOverviews(model, sp, extras);
  // ✕ on the backup card = 2E's "Later" (same 7-day snooze as on S-23), the others hide through dismissedCards.
  const dismiss = (id: ReminderKind) => (id === 'backup' ? backup.later() : dismissReminder(db, id, sp.today));
  return { vm, sp, model, view, dismiss };
}

/**
 * Perf round 3: after the common presets' period views (`useWarmPeriodViews`, priority 1), build their Overview too
 * (idle queue, priority 2), so a period change in S-05 only draws.
 */
function useWarmOverviews(model: EngineModel, sp: ShopAndPeriod, x: OverviewExtras): void {
  'use no memo';
  const key = [sp.shopIds.join(','), sp.period.from, sp.period.to, sp.today, sp.isAll, JSON.stringify(x.dismissed), x.lastImport, x.backupCard?.daysAgo ?? 'none'].join('|');
  useEffect(() => {
    const tm = sharedThroughMonth(sp.period, sp.today);
    const todo = COMMON_PRESETS.map((p) => periodPreset(p, sp.today)).filter((p) => sharedThroughMonth(p, sp.today) === tm);
    // B-21 shop switch (A13 JS 1.5 s): the other scopes of the S-03 switcher for the period on screen, lowest priority
    // — "All shops" first, then the other active shops — Overview + the default Listings table.
    const scopes: Pick<ShopAndPeriod, 'shopIds' | 'isAll'>[] = [];
    if (sp.allShopsEnabled && !sp.isAll) scopes.push({ shopIds: sp.activeShops.map((s) => s.id), isAll: true });
    for (const shop of sp.activeShops) {
      if (sp.isAll || shop.id !== sp.shop?.id) scopes.push({ shopIds: [shop.id], isAll: false });
    }
    replaceIdleTasks(
      'overviews',
      [
        ...todo.map((period) => ({
          priority: 2,
          run: () => void overviewFor(model, cachedPeriodView(model, sp.shopIds, period), { ...sp, period, previous: previousPeriod(period) }, x),
        })),
        ...scopes.slice(0, 4).flatMap((scope) => {
          const other = { ...sp, ...scope };
          return [
            {
              priority: 3,
              // Same memo key as that scope's own Overview: its own last import date.
              run: () => void overviewFor(model, cachedPeriodView(model, scope.shopIds, sp.period), other, { ...x, lastImport: lastImportAt(db, scope.shopIds) }),
            },
            { priority: 4, run: () => void listingTableFor(model, cachedPeriodView(model, scope.shopIds, sp.period), other, DEFAULT_TABLE_OPTS) },
          ];
        }),
      ],
      1500,
    );
    return () => cancelIdleTasks('overviews');
    // `key` covers everything read here; `sp` / `x` are new objects each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, key]);
}
