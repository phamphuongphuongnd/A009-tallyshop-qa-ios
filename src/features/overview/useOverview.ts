/** S-04 hook: `const { vm, sp, dismiss } = useOverview()`. 'use no memo' (fact react-compiler-use-no-memo). */
import { useBackupReminder } from '@/backup';
import { db } from '@/db/client';
import { listImports } from '@/db/repos/entries';
import type { AppDb } from '@/db/types';
import { useLive } from '@/db/useLive';
import { readDismissedCards, saveDismissedCards } from '@/state/shopAndPeriodStore';
import { todayIso } from '@/state/today';
import { memoForModel } from '@/state/engineCache';
import { usePeriodView } from '@/state/useShopAndPeriod';

import { buildOverview, dismissCard, type ReminderKind } from './overview';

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

export function useOverview() {
  'use no memo';
  const { model, view, sp } = usePeriodView();
  const dismissed = useLive(() => readDismissedCards(db), [], ['settings']);
  const key = sp.shopIds.join(',');
  const lastImport = useLive(() => lastImportAt(db, sp.shopIds), [key], ['imports']);
  const backup = useBackupReminder();
  // 2E's rule (last backup > 30 days, or 30 days after the first real shop when never backed up; its own snooze).
  const backupCard = backup.show ? { daysAgo: backup.days } : null;
  const memoKey = ['ov', key, sp.period.from, sp.period.to, sp.today, sp.isAll, JSON.stringify(dismissed), lastImport, backupCard?.daysAgo ?? 'none'].join('|');
  const vm = memoForModel(model, memoKey, () =>
    buildOverview(model, view, { today: sp.today, previous: sp.previous, isAll: sp.isAll, shops: sp.shops, dismissed, lastImportAt: lastImport, backup: backupCard }),
  );
  // ✕ on the backup card = 2E's "Later" (same 7-day snooze as on S-23), the others hide through dismissedCards.
  const dismiss = (id: ReminderKind) => (id === 'backup' ? backup.later() : dismissReminder(db, id, sp.today));
  return { vm, sp, model, dismiss };
}
