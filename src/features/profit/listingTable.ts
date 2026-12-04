/**
 * S-06 Listings (F-09): the profit table of the period — filter chips, 6 sorts (default Net profit low → high),
 * search by name, listings without sales last, shop name on rows in All shops.
 * Input: `view.listings` of `usePeriodView()` (every Listing of the shop(s), archived included).
 */
import type { Id, ListingPeriodResult, Period, StatusChip } from '@/engine';
import { t } from '@/i18n';

import { formatPeriod } from '../period/format';
import { marginPct, shopNameMap, type ShopMeta } from './format';

export type ListingFilter = 'all' | 'losing' | 'belowBreakEven' | 'noAds' | 'archived' | 'needsCost';
/** S-06 chips; "Needs unit cost" is shown only while some listing needs one (or it is selected). */
export const LISTING_FILTERS: readonly ListingFilter[] = ['all', 'losing', 'belowBreakEven', 'noAds', 'archived', 'needsCost'];

export type ListingSort = 'netAsc' | 'netDesc' | 'revenue' | 'margin' | 'roas' | 'name';
export const LISTING_SORTS: readonly ListingSort[] = ['netAsc', 'netDesc', 'revenue', 'margin', 'roas', 'name'];
export const DEFAULT_LISTING_SORT: ListingSort = 'netAsc';

export interface ListingRow {
  /** Stable list key. */
  key: string;
  listingId: Id;
  shopId: Id;
  /** All shops only (small shop name on the card). */
  shopName: string | null;
  shopColor: string | null;
  name: string;
  archived: boolean;
  units: number;
  revenueCents: number;
  netCents: number;
  /** NetProfit / Revenue (fraction) and the same in % with one decimal; null without revenue. */
  margin: number | null;
  marginPct: number | null;
  roas: number | null;
  breakEven: number | null;
  roasHundredths: number | null;
  breakEvenHundredths: number | null;
  status: StatusChip;
  /** Filter flags from the engine: Net < 0; ROAS below break-even (or ads with profit before ads ≤ 0). */
  losing: boolean;
  belowBreakEven: boolean;
  /** No order in the period: shown with chip "No sales", always after the others. */
  noSales: boolean;
  costMissing: boolean;
  /** No unit cost yet (created by a CSV import, no cost entered, or sold without one): "Needs unit cost". */
  needsCost: boolean;
}

export function listingRow(l: ListingPeriodResult, shopName: string | null, shopColor: string | null, hasCost = true): ListingRow {
  return {
    key: `${String(l.shopId)}:${String(l.listingId)}`,
    listingId: l.listingId,
    shopId: l.shopId,
    shopName,
    shopColor,
    name: l.listing?.name ?? '',
    archived: !!l.listing?.archivedAt,
    units: l.units,
    revenueCents: l.revenue,
    netCents: l.netProfit,
    margin: l.margin,
    marginPct: marginPct(l.margin),
    roas: l.roas,
    breakEven: l.breakEvenRoas,
    roasHundredths: l.roasHundredths,
    breakEvenHundredths: l.breakEvenHundredths,
    status: l.status,
    losing: l.losing,
    belowBreakEven: l.belowBreakEven,
    noSales: l.orders === 0,
    costMissing: l.costMissing,
    needsCost: !!l.listing?.needsCost || l.costMissing || !hasCost,
  };
}

/** Which rows a chip keeps. Archived listings only show under "Archived". */
export function matchesFilter(r: ListingRow, f: ListingFilter): boolean {
  if (f === 'archived') return r.archived;
  if (r.archived) return false;
  switch (f) {
    case 'all':
      return true;
    case 'losing':
      return r.losing;
    case 'belowBreakEven':
      return r.belowBreakEven;
    case 'noAds':
      return !r.noSales && r.roas === null;
    case 'needsCost':
      return r.needsCost;
  }
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export function matchesSearch(r: ListingRow, query: string): boolean {
  const q = norm(query);
  return q === '' || norm(r.name).includes(q);
}

/**
 * B-12: ONE collator. `a.localeCompare(b, 'en', { sensitivity: 'base' })` builds a new collator on every call on Hermes,
 * and the sort below used it as the tie-break of every comparison (300 listings → thousands of calls, most of S-06's
 * first-open JS on the device). Same order: names compared case- and accent-insensitively.
 */
let collator: Intl.Collator | undefined;
/** Built on the first comparison, not when the module loads: the constructor is ~50 ms on the A13 (cold start, 1A). */
const collate = (a: string, b: string): number => (collator ??= new Intl.Collator('en', { sensitivity: 'base' })).compare(a, b);

/** Rank of each row's name (equal names share a rank): n log n collator calls once, then the sorts compare integers. */
function nameRanks(rows: readonly ListingRow[]): Int32Array {
  const order = rows.map((_, i) => i).sort((a, b) => collate(rows[a].name, rows[b].name));
  const rank = new Int32Array(rows.length);
  order.forEach((idx, k) => {
    const prev = k > 0 ? order[k - 1] : -1;
    rank[idx] = prev >= 0 && collate(rows[prev].name, rows[idx].name) === 0 ? rank[prev] : k;
  });
  return rank;
}
/** null last whatever the direction. */
const desc = (x: number | null, y: number | null) => (x === null ? (y === null ? 0 : 1) : y === null ? -1 : y - x);

function compare(sort: ListingSort, a: ListingRow, b: ListingRow, byName: () => number): number {
  switch (sort) {
    case 'netAsc':
      return a.netCents - b.netCents;
    case 'netDesc':
      return b.netCents - a.netCents;
    case 'revenue':
      return b.revenueCents - a.revenueCents;
    case 'margin':
      return desc(a.margin, b.margin);
    case 'roas':
      return desc(a.roas, b.roas);
    case 'name':
      return byName();
  }
}

/** Sorted copy: listings with sales by `sort` (ties by name, then listing order), then "No sales" ones by name. */
export function sortListingRows(rows: readonly ListingRow[], sort: ListingSort): ListingRow[] {
  const rank = nameRanks(rows);
  return rows
    .map((r, i) => ({ r, i, n: rank[i] }))
    .sort((x, y) => {
      if (x.r.noSales !== y.r.noSales) return x.r.noSales ? 1 : -1;
      const c = x.r.noSales ? 0 : compare(sort, x.r, y.r, () => x.n - y.n);
      return c || x.n - y.n || x.i - y.i;
    })
    .map((x) => x.r);
}

export interface ListingTableOptions {
  filter?: ListingFilter;
  sort?: ListingSort;
  query?: string;
  /** All shops: rows carry the shop name. */
  showShop?: boolean;
  shops?: readonly ShopMeta[];
  /** Listings with a unit cost of their own (engine `unitCosts`, variation null); omitted = assume all have one. */
  costedIds?: ReadonlySet<Id>;
  /** Rows already built for these listings (`listingRows`): a chip / sort / search change reuses the same objects. */
  allRows?: readonly ListingRow[];
}

/** Every listing of the view as a row (before filter / search / sort). */
export function listingRows(listings: readonly ListingPeriodResult[], opts: Pick<ListingTableOptions, 'showShop' | 'shops' | 'costedIds'> = {}): ListingRow[] {
  const shops = shopNameMap(opts.shops ?? []);
  return listings
    .filter((l) => l.listing !== undefined)
    .map((l) => {
      const s = opts.showShop ? shops.get(l.shopId) : undefined;
      return listingRow(l, s?.name ?? null, s?.color ?? null, opts.costedIds ? opts.costedIds.has(l.listingId) : true);
    });
}

export interface ListingTable {
  rows: ListingRow[];
  /** Count per chip (search applied), e.g. "Losing money 1". */
  counts: Record<ListingFilter, number>;
  /** 'noListings' = the shop(s) have no listing at all; 'noMatch' = the filter / search hides everything. */
  empty: 'noListings' | 'noMatch' | null;
  /** "No listings match 'Below break-even' in Nov 2026." */
  emptyText: string | null;
  filter: ListingFilter;
  sort: ListingSort;
}

export function buildListingTable(listings: readonly ListingPeriodResult[], period: Period, opts: ListingTableOptions = {}): ListingTable {
  const filter = opts.filter ?? 'all';
  const sort = opts.sort ?? DEFAULT_LISTING_SORT;
  const query = opts.query ?? '';
  const all = opts.allRows ?? listingRows(listings, opts);
  const searched = all.filter((r) => matchesSearch(r, query));
  const counts = Object.fromEntries(LISTING_FILTERS.map((f) => [f, searched.filter((r) => matchesFilter(r, f)).length])) as Record<ListingFilter, number>;
  const rows = sortListingRows(
    searched.filter((r) => matchesFilter(r, filter)),
    sort,
  );
  let empty: ListingTable['empty'] = null;
  let emptyText: string | null = null;
  if (all.length === 0) {
    empty = 'noListings';
    emptyText = t('profit:s06.empty.title');
  } else if (rows.length === 0) {
    empty = 'noMatch';
    const what = query.trim() !== '' && filter === 'all' ? query.trim() : t(`profit:s06.filters.${filter}`);
    emptyText = t('profit:s06.noMatch', { what, period: formatPeriod(period) });
  }
  return { rows, counts, empty, emptyText, filter, sort };
}
