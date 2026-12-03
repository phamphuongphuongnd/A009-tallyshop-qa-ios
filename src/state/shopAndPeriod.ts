/**
 * Shared "shop on screen + period" state (S-03, S-05), pure part: types, parsing, resolving to engine inputs.
 * Kept in the DB settings table (shopAndPeriodStore.ts) so every tab sees the same choice and it survives a restart;
 * the hooks are in useShopAndPeriod.ts.
 */
import { addDays, daysInclusive, isIsoDate, periodPreset, type IsoDate, type Period, type PeriodPreset } from '@/engine';

/** S-03: a shop id, or All shops. */
export type ShopSelection = number | 'all';

/** S-05 choice as saved: a preset (moves with today) or a fixed custom range. */
export type PeriodChoice = { kind: 'preset'; preset: PeriodPreset } | { kind: 'custom'; from: IsoDate; to: IsoDate };

/** Order of the S-05 list. */
export const PERIOD_PRESETS: readonly PeriodPreset[] = ['thisMonth', 'lastMonth', 'last30', 'thisQuarter', 'thisYear', 'lastYear'];

/** product.md §3.1: the period defaults to "This month". */
export const DEFAULT_PERIOD: PeriodChoice = { kind: 'preset', preset: 'thisMonth' };

/** Custom range: at most 3 years (S-05). */
export const MAX_CUSTOM_YEARS = 3;

export type CustomRangeError = 'invalidDate' | 'toBeforeFrom' | 'tooLong';

/** Last day a custom range starting `from` may end on: the day before the same date 3 years later. */
export function maxCustomTo(from: IsoDate): IsoDate {
  const y = Number(from.slice(0, 4)) + MAX_CUSTOM_YEARS;
  const md = from.slice(4);
  // Feb 29 → Mar 1 three years later (not a leap year), minus a day = Feb 28.
  const same = isIsoDate(`${y}${md}`) ? `${y}${md}` : `${y}-03-01`;
  return addDays(same, -1);
}

/** S-05 Custom range check: both dates valid, to ≥ from, at most 3 years. null = OK. */
export function validateCustomRange(from: string, to: string): CustomRangeError | null {
  if (!isIsoDate(from) || !isIsoDate(to)) return 'invalidDate';
  if (to < from) return 'toBeforeFrom';
  if (to > maxCustomTo(from)) return 'tooLong';
  return null;
}

/** The dates a choice covers today. A broken custom range falls back to "This month". */
export function resolvePeriod(choice: PeriodChoice, today: IsoDate): Period {
  if (choice.kind === 'custom') {
    return validateCustomRange(choice.from, choice.to) === null ? { from: choice.from, to: choice.to } : periodPreset('thisMonth', today);
  }
  return periodPreset(choice.preset, today);
}

/** Saved JSON → choice; anything unknown or broken → "This month". */
export function parsePeriodChoice(raw: unknown): PeriodChoice {
  if (!raw || typeof raw !== 'object') return DEFAULT_PERIOD;
  const o = raw as Record<string, unknown>;
  if (o.kind === 'preset' && typeof o.preset === 'string' && (PERIOD_PRESETS as readonly string[]).includes(o.preset)) {
    return { kind: 'preset', preset: o.preset as PeriodPreset };
  }
  if (o.kind === 'custom' && typeof o.from === 'string' && typeof o.to === 'string' && validateCustomRange(o.from, o.to) === null) {
    return { kind: 'custom', from: o.from, to: o.to };
  }
  return DEFAULT_PERIOD;
}

export function samePeriodChoice(a: PeriodChoice, b: PeriodChoice): boolean {
  if (a.kind === 'preset' && b.kind === 'preset') return a.preset === b.preset;
  if (a.kind === 'custom' && b.kind === 'custom') return a.from === b.from && a.to === b.to;
  return false;
}

/** Number of days in a period (both ends). */
export const periodDays = (p: Period) => daysInclusive(p.from, p.to);

/** What the resolver needs of a shop row (DB `Shop` fits). */
export interface ShopLike {
  id: number;
  archivedAt?: string | null;
}

export interface ResolvedShops<S extends ShopLike = ShopLike> {
  /** What is on screen: one shop id, or 'all'. */
  selection: ShopSelection;
  isAll: boolean;
  /** The shop on screen (null for All shops / no shop yet). */
  shop: S | null;
  /** Shops the numbers cover (engine `shopIds`): the one shop, or every active shop for All shops. */
  shopIds: number[];
  /** Active (not archived) shops, in sort order. */
  activeShops: S[];
  /** S-03: All shops is a real choice only with 2+ active shops (otherwise shown dimmed). */
  allShopsEnabled: boolean;
}

/**
 * Saved selection → what to show. `null` (never chosen), a deleted shop or an archived shop → the first active shop
 * (or the first shop at all when every shop is archived). 'all' with fewer than 2 active shops → that one shop.
 */
export function resolveShopSelection<S extends ShopLike>(saved: ShopSelection | null, shops: readonly S[]): ResolvedShops<S> {
  const active = shops.filter((s) => !s.archivedAt);
  const allShopsEnabled = active.length >= 2;
  if (saved === 'all' && allShopsEnabled) {
    return { selection: 'all', isAll: true, shop: null, shopIds: active.map((s) => s.id), activeShops: active, allShopsEnabled };
  }
  const chosen = typeof saved === 'number' ? active.find((s) => s.id === saved) : undefined;
  const shop = chosen ?? active[0] ?? shops[0] ?? null;
  return {
    selection: shop ? shop.id : 'all',
    isAll: false,
    shop,
    shopIds: shop ? [shop.id] : [],
    activeShops: active,
    allShopsEnabled,
  };
}

/**
 * Month to expand repeating overheads through (`loadEngineData` throughMonth): the later of the period's last month
 * and this month, so "This month" and a future custom range both see their repeats.
 */
export function throughMonthFor(period: Period, today: IsoDate): string {
  const a = period.to.slice(0, 7);
  const b = today.slice(0, 7);
  return a > b ? a : b;
}

/**
 * throughMonth of the shared model: the later of the period's last month and December of this year — stable while the
 * period moves inside this year (changing period never rebuilds the model) and far enough for reports of this year.
 */
export function sharedThroughMonth(period: Period, today: IsoDate, atLeast?: string): string {
  const months = [period.to.slice(0, 7), `${today.slice(0, 4)}-12`, atLeast ?? ''];
  return months.reduce((a, b) => (b > a ? b : a));
}
