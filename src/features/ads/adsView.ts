/**
 * S-15 Ads (F-08): hero, listings with ads worst first (ROAS − break-even), entries grouped by date range,
 * first-time help card, gap reminder, empty state.
 */
import type { AdEntry, AllShopsPeriodResult, EngineModel, Id, IsoDate, StatusChip } from '@/engine';
import { t } from '@/i18n';

import { formatPeriod, formatRange } from '../period/format';
import { money, shopNameMap, type ShopMeta } from '../profit/format';
import { latestAdGap, type AdGap } from './adGaps';

export interface AdsListingRow {
  key: string;
  listingId: Id;
  shopId: Id;
  shopName: string | null;
  name: string;
  spendCents: number;
  adRevenueCents: number;
  roas: number | null;
  breakEven: number | null;
  roasHundredths: number | null;
  breakEvenHundredths: number | null;
  netCents: number;
  status: StatusChip;
}

export interface AdEntryGroup {
  key: string;
  shopId: Id;
  shopName: string | null;
  from: IsoDate;
  to: IsoDate;
  kind: 'byListing' | 'wholeShop';
  /** Entries to open in S-16 / delete together (swipe → Undo restores them all). */
  entryIds: Id[];
  entries: AdEntry[];
  listingCount: number;
  /** Full amounts of the entries (not cut by the period). */
  spendCents: number;
  adRevenueCents: number;
  adOrders: number;
  /** Whole shop with no listing revenue in its range: all of it is shop-level ads. */
  shopLevel: boolean;
  /** "Nov 1–30 · By listing · 2 listings · $127.00" / "Nov 16–30 · Whole shop · $15.00 (estimated split)". */
  text: string;
  /** Row (mockup): "Nov 1–30 · By listing" / "2 listings" + amount on the right. */
  title: string;
  subtitle: string;
}

export interface AdsView {
  periodLabel: string;
  hero: {
    adSpendCents: number;
    adRevenueCents: number;
    roas: number | null;
    breakEven: number | null;
    roasHundredths: number | null;
    breakEvenHundredths: number | null;
    status: StatusChip;
    /** Part of the spend no listing could take ("Shop-level ads (no sales in range)"). */
    shopLevelCents: number;
  };
  rows: AdsListingRow[];
  groups: AdEntryGroup[];
  /** First-time help card (hidden once closed: settings `adsHelpSeen`). */
  showHelp: boolean;
  helpText: string;
  gap: AdGap | null;
  gapText: string | null;
  /** No entry overlaps the period: "No Etsy Ads entered for Nov 2026". */
  empty: boolean;
  emptyTitle: string | null;
}

/** ROAS − break-even, worst first; break-even n/a (profit before ads ≤ 0) counts as worst. */
function gapScore(r: AdsListingRow): number {
  if (r.breakEven === null) return -Infinity;
  return (r.roas ?? 0) - r.breakEven;
}

export function sortAdsRows(rows: readonly AdsListingRow[]): AdsListingRow[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const x = gapScore(a.r);
      const y = gapScore(b.r);
      if (x !== y) return x === -Infinity ? -1 : y === -Infinity ? 1 : x - y;
      return a.r.netCents - b.r.netCents || a.i - b.i;
    })
    .map((x) => x.r);
}

function groupText(g: Omit<AdEntryGroup, 'text' | 'title' | 'subtitle'>): string {
  const range = formatRange(g.from, g.to);
  if (g.kind === 'byListing') return t('profit:s15.groupByListing', { range, count: g.listingCount, amount: money(g.spendCents) });
  return t(g.shopLevel ? 'profit:s15.groupWholeShopLevel' : 'profit:s15.groupWholeShop', { range, amount: money(g.spendCents) });
}

function groupRows(g: Omit<AdEntryGroup, 'text' | 'title' | 'subtitle'>): { title: string; subtitle: string } {
  const range = formatRange(g.from, g.to);
  if (g.kind === 'byListing') return { title: t('profit:s15.groupTitleByListing', { range }), subtitle: t('profit:s15.groupSubByListing', { count: g.listingCount }) };
  return { title: t('profit:s15.groupTitleWhole', { range }), subtitle: t(g.shopLevel ? 'profit:s15.groupSubShopLevel' : 'profit:s15.groupSubWhole') };
}

/**
 * text / title / subtitle are worked out when a row first reads them (the list draws ~15 of ~1,000 groups): three
 * i18next calls per group were ~250 of buildAdsView's 265 ms in a year view (jest; the A13 profile shows `translate`
 * in the All shops path). Enumerable getters, so spreading / toEqual see the same values as before.
 */
function withLazyTexts(g: Omit<AdEntryGroup, 'text' | 'title' | 'subtitle'>): AdEntryGroup {
  let text: string | undefined;
  let rows: { title: string; subtitle: string } | undefined;
  Object.defineProperties(g, {
    text: { enumerable: true, get: () => (text ??= groupText(g)) },
    title: { enumerable: true, get: () => (rows ??= groupRows(g)).title },
    subtitle: { enumerable: true, get: () => (rows ??= groupRows(g)).subtitle },
  });
  return g as AdEntryGroup;
}

export function groupAdEntries(view: AllShopsPeriodResult, shopNames: ReadonlyMap<Id, ShopMeta> | null): AdEntryGroup[] {
  const groups = new Map<string, Omit<AdEntryGroup, 'text' | 'title' | 'subtitle'>>();
  for (const s of view.shops) {
    const shopLevelIds = new Set(s.shopLevelAds.lines.map((l) => l.entry.id));
    for (const e of s.adEntries) {
      const kind = e.listingId === null ? 'wholeShop' : 'byListing';
      const key = `${String(s.shopId)}|${e.fromDate}|${e.toDate}|${kind}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          key,
          shopId: s.shopId,
          shopName: shopNames?.get(s.shopId)?.name ?? null,
          from: e.fromDate,
          to: e.toDate,
          kind,
          entryIds: [],
          entries: [],
          listingCount: 0,
          spendCents: 0,
          adRevenueCents: 0,
          adOrders: 0,
          shopLevel: false,
        };
        groups.set(key, g);
      }
      g.entryIds.push(e.id);
      g.entries.push(e);
      if (e.listingId !== null) g.listingCount = new Set(g.entries.map((x) => x.listingId)).size;
      g.spendCents += e.spendCents;
      g.adRevenueCents += e.adRevenueCents;
      g.adOrders += e.adOrders;
      if (shopLevelIds.has(e.id)) g.shopLevel = true;
    }
  }
  return [...groups.values()]
    // Oldest range first (as the mockup: "Nov 1–30 · By listing" above "Nov 16–30 · Whole shop"); By listing first on ties.
    .sort((a, b) => (a.from !== b.from ? (a.from < b.from ? -1 : 1) : a.to !== b.to ? (a.to < b.to ? -1 : 1) : a.kind === b.kind ? 0 : a.kind === 'byListing' ? -1 : 1))
    .map(withLazyTexts);
}

export interface AdsViewOptions {
  today: IsoDate;
  /** All shops: names on rows and groups. */
  showShop?: boolean;
  shops?: readonly ShopMeta[];
  /** settings.adsHelpSeen */
  helpSeen?: boolean;
}

export function buildAdsView(model: EngineModel, view: AllShopsPeriodResult, opts: AdsViewOptions): AdsView {
  const names = opts.showShop ? shopNameMap(opts.shops ?? []) : null;
  const rows = sortAdsRows(
    view.listings
      .filter((l) => l.adSpendCents > 0 || l.adRevenueCents > 0)
      .map((l) => ({
        key: `${String(l.shopId)}:${String(l.listingId)}`,
        listingId: l.listingId,
        shopId: l.shopId,
        shopName: names?.get(l.shopId)?.name ?? null,
        name: l.listing?.name ?? '',
        spendCents: l.adSpendCents,
        adRevenueCents: l.adRevenueCents,
        roas: l.roas,
        breakEven: l.breakEvenRoas,
        roasHundredths: l.roasHundredths,
        breakEvenHundredths: l.breakEvenHundredths,
        netCents: l.netProfit,
        status: l.status,
      })),
  );
  const groups = groupAdEntries(view, names);
  const shopIds = view.shops.map((s) => s.shopId);
  const gap = latestAdGap(model.adEntriesByShop, shopIds, view.period, opts.today);
  const periodLabel = formatPeriod(view.period);
  const empty = groups.length === 0;
  return {
    periodLabel,
    hero: {
      adSpendCents: view.adSpendCents,
      adRevenueCents: view.adRevenueCents,
      roas: view.roas,
      breakEven: view.breakEvenRoas,
      roasHundredths: view.roasHundredths,
      breakEvenHundredths: view.breakEvenHundredths,
      status: view.status,
      shopLevelCents: view.shopLevelAdSpendCents,
    },
    rows,
    groups,
    showHelp: !opts.helpSeen,
    helpText: t('profit:s15.help'),
    gap,
    gapText: gap ? t('profit:reminders.adGap', { range: formatRange(gap.from, gap.to) }) : null,
    empty,
    emptyTitle: empty ? t('profit:s15.empty.title', { period: periodLabel }) : null,
  };
}
