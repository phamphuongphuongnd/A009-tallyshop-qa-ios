/**
 * "No ad spend entered for Nov 17–30" (S-04 reminder card, S-15): days of the period up to today that no Ad entry of
 * the shop covers — only after the shop already has an entry earlier (a shop that never ran ads gets no nagging).
 */
import { addDays, type AdEntry, type Id, type IsoDate, type Period } from '@/engine';

export interface AdGap {
  shopId: Id;
  from: IsoDate;
  to: IsoDate;
}

/** Uncovered day ranges of one shop inside [period.from, min(period.to, today)], oldest first. */
export function adGapsForShop(shopId: Id, entries: readonly AdEntry[], period: Period, today: IsoDate): AdGap[] {
  const end = period.to < today ? period.to : today;
  if (end < period.from || entries.length === 0) return [];
  const ranges = entries
    .filter((e) => e.toDate >= period.from && e.fromDate <= end)
    .map((e) => ({ from: e.fromDate, to: e.toDate }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const firstEntry = entries.reduce((m, e) => (e.fromDate < m ? e.fromDate : m), entries[0].fromDate);

  const gaps: AdGap[] = [];
  let cursor = period.from; // first day not known to be covered
  for (const r of ranges) {
    if (r.from > cursor) gaps.push({ shopId, from: cursor, to: addDays(r.from, -1) });
    const next = addDays(r.to, 1);
    if (next > cursor) cursor = next;
    if (cursor > end) break;
  }
  if (cursor <= end) gaps.push({ shopId, from: cursor, to: end });
  // Only gaps after the shop's first entry ("only when the shop has an entry before").
  return gaps.filter((g) => g.from > firstEntry).map((g) => (g.to > end ? { ...g, to: end } : g));
}

/** Latest gap over several shops (the reminder shows one; "Add ad spend" opens S-16 with its shop and dates). */
export function latestAdGap(entriesByShop: ReadonlyMap<Id, readonly AdEntry[]>, shopIds: readonly Id[], period: Period, today: IsoDate): AdGap | null {
  let best: AdGap | null = null;
  for (const id of shopIds) {
    const gaps = adGapsForShop(id, entriesByShop.get(id) ?? [], period, today);
    const last = gaps[gaps.length - 1];
    if (last && (!best || last.to > best.to || (last.to === best.to && last.from < best.from))) best = last;
  }
  return best;
}
