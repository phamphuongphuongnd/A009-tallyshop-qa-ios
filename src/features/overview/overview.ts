/**
 * S-04 Overview (F-11): hero Listings net + change vs the previous period, After overheads / After labor, waterfall,
 * 4 tiles, Held by Etsy card, Losing money (top 3) or the green card, All shops rows, reminder cards, empty state.
 */
import {
  addDays,
  payoutsForShops,
  waterfall,
  worstListings,
  type AllShopsPeriodResult,
  type EngineModel,
  type Id,
  type IsoDate,
  type Period,
  type StatusChip,
  type WaterfallStep,
} from '@/engine';
import { t } from '@/i18n';
import { cachedPeriodView } from '@/state/engineCache';

import { latestAdGap, type AdGap } from '../ads/adGaps';
import { comparisonName, formatDayMonth, formatPeriod, formatRange } from '../period/format';
import { money, shopNameMap, type ShopMeta } from '../profit/format';

/** "✕" on a reminder hides it for 7 days. */
export const DISMISS_DAYS = 7;
/** "Import your latest Etsy CSV" once the last import is this many days old. */
export const IMPORT_REMINDER_DAYS = 7;

export type ReminderKind = 'adGap' | 'estimatedLabels' | 'backup' | 'import';

export interface ReminderCard {
  /** Key for dismissing (settings `dismissedCards`). */
  id: ReminderKind;
  kind: ReminderKind;
  text: string;
  /** Button: "Add ad spend" · "Review" · "Back up" · "Import". */
  actionLabel: string;
  /** adGap: shop + dates to prefill S-16. */
  gap?: AdGap;
  /** estimatedLabels: orders to review. */
  count?: number;
}

export interface LosingRow {
  listingId: Id;
  shopId: Id;
  name: string;
  shopName: string | null;
  netCents: number;
  roasHundredths: number | null;
  breakEvenHundredths: number | null;
  roas: number | null;
  breakEven: number | null;
}

export interface ShopRow {
  shopId: Id;
  name: string;
  color: string | null;
  listingsNetCents: number;
  roasHundredths: number | null;
  breakEvenHundredths: number | null;
  status: StatusChip;
}

export interface OverviewWaterfallStep extends WaterfallStep {
  label: string;
  /** One sentence shown when the bar is tapped. */
  explain: string;
}

/** 2E plugs the backup reminder in here (S-23 "last backup 34 days ago"); null = no card. */
export interface BackupReminderInput {
  /** Days since the last backup; null = never backed up. */
  daysAgo: number | null;
}

export interface OverviewOptions {
  today: IsoDate;
  previous: Period;
  isAll: boolean;
  shops: readonly ShopMeta[];
  /** settings `dismissedCards`: card id → first day it shows again. */
  dismissed?: Readonly<Record<string, string>>;
  /** Latest CSV import (imports.at, ISO timestamp) of the shop(s); null = never imported. */
  lastImportAt?: string | null;
  backup?: BackupReminderInput | null;
}

export interface OverviewView {
  period: Period;
  periodLabel: string;
  /** No order in the period: "No orders in Nov 2026" (reminders and Held still shown). */
  empty: boolean;
  emptyTitle: string | null;
  hero: {
    /** Listings net (before overheads): Σ listing Net − shop-level ads. */
    netCents: number;
    /** Change vs the previous period; null when that period has no data (hidden). */
    deltaCents: number | null;
    /** "▲ $41.20 vs Oct". */
    deltaText: string | null;
    /** "vs Oct" (the UI kit's Delta draws arrow + amount). */
    deltaVs: string | null;
    /** Shop net, only when overheads fall in the period. */
    afterOverheadsCents: number | null;
    afterLaborCents: number | null;
  };
  waterfall: OverviewWaterfallStep[];
  tiles: {
    revenueCents: number;
    units: number;
    etsyFeesCents: number;
    /** Etsy fees as % of revenue, one decimal; null without revenue. */
    etsyFeesPct: number | null;
    adSpendCents: number;
    /** Ad entries counted in the period ("3 entries"). */
    adEntries: number;
    roas: number | null;
    breakEven: number | null;
    roasHundredths: number | null;
    breakEvenHundredths: number | null;
    status: StatusChip;
  };
  held: {
    heldCents: number;
    notPaidOut: number;
    /** "3 orders not paid out yet". */
    text: string;
    /** Some shop's Held is negative (yellow card on S-17). */
    negative: boolean;
  };
  losing: LosingRow[];
  /** "No listing lost money in Nov 2026." when `losing` is empty and something sold. */
  noLosersText: string | null;
  /** All shops: one row per shop. */
  shopRows: ShopRow[];
  reminders: ReminderCard[];
}

export function labelWaterfall(steps: readonly WaterfallStep[]): OverviewWaterfallStep[] {
  return steps.map((s) => ({
    ...s,
    // `+ 0` turns the engine's −0 (a zero cost) into 0.
    amountCents: s.amountCents + 0,
    label: t(`profit:waterfall.${s.key}`),
    explain: t(`profit:waterfall.explain.${s.key}`),
  }));
}

/** Card hidden while today is before its saved "show again" day. */
export const isDismissed = (dismissed: Readonly<Record<string, string>> | undefined, id: string, today: IsoDate) =>
  !!dismissed && typeof dismissed[id] === 'string' && today < dismissed[id];

/** New `dismissedCards` value after "✕" (expired entries dropped). */
export function dismissCard(dismissed: Readonly<Record<string, string>>, id: string, today: IsoDate): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(dismissed)) if (today < v) out[k] = v;
  out[id] = addDays(today, DISMISS_DAYS);
  return out;
}

/** imports.at (UTC ISO) → the phone's local date. */
export function localDateOf(at: string): IsoDate {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export function buildReminders(model: EngineModel, view: AllShopsPeriodResult, o: OverviewOptions): ReminderCard[] {
  const cards: ReminderCard[] = [];
  const gap = latestAdGap(
    model.adEntriesByShop,
    view.shops.map((s) => s.shopId),
    view.period,
    o.today,
  );
  if (gap) {
    cards.push({ id: 'adGap', kind: 'adGap', text: t('profit:reminders.adGap', { range: formatRange(gap.from, gap.to) }), actionLabel: t('profit:reminders.addAdSpend'), gap });
  }
  if (view.estimatedLabelOrders > 0) {
    cards.push({
      id: 'estimatedLabels',
      kind: 'estimatedLabels',
      text: t('profit:reminders.estimatedLabels', { count: view.estimatedLabelOrders }),
      actionLabel: t('profit:reminders.review'),
      count: view.estimatedLabelOrders,
    });
  }
  if (o.backup) {
    cards.push({
      id: 'backup',
      kind: 'backup',
      text: o.backup.daysAgo === null ? t('profit:reminders.backupNever') : t('profit:reminders.backup', { count: o.backup.daysAgo }),
      actionLabel: t('profit:reminders.backUp'),
    });
  }
  if (o.lastImportAt) {
    const last = localDateOf(o.lastImportAt);
    if (daysBetween(last, o.today) >= IMPORT_REMINDER_DAYS) {
      cards.push({ id: 'import', kind: 'import', text: t('profit:reminders.import', { date: formatDayMonth(last) }), actionLabel: t('profit:reminders.importAction') });
    }
  }
  return cards.filter((c) => !isDismissed(o.dismissed, c.id, o.today));
}

export function buildOverview(model: EngineModel, view: AllShopsPeriodResult, o: OverviewOptions): OverviewView {
  const shopIds = view.shops.map((s) => s.shopId);
  const names = shopNameMap(o.shops);
  const periodLabel = formatPeriod(view.period);
  const prev = cachedPeriodView(model, shopIds, o.previous);
  const hasPrev = prev.orders > 0 || prev.adSpendCents > 0;
  const deltaCents = hasPrev ? view.listingsNet - prev.listingsNet : null;
  // As of today: a future custom period expands repeating overheads ahead, which Etsy has not charged yet.
  const payouts = payoutsForShops(model, shopIds, o.today);
  const losing = worstListings(view.listings, 3).map((l) => ({
    listingId: l.listingId,
    shopId: l.shopId,
    name: l.listing?.name ?? '',
    shopName: names.get(l.shopId)?.name ?? null,
    netCents: l.netProfit,
    roasHundredths: l.roasHundredths,
    breakEvenHundredths: l.breakEvenHundredths,
    roas: l.roas,
    breakEven: l.breakEvenRoas,
  }));
  const empty = view.orders === 0;
  return {
    period: view.period,
    periodLabel,
    empty,
    emptyTitle: empty ? t('profit:s04.empty.title', { period: periodLabel }) : null,
    hero: {
      netCents: view.listingsNet,
      deltaCents,
      deltaText:
        deltaCents === null
          ? null
          : t('profit:s04.delta', { arrow: deltaCents < 0 ? '▼' : '▲', amount: money(Math.abs(deltaCents)), name: comparisonName(o.previous) }),
      deltaVs: deltaCents === null ? null : t('profit:s04.vs', { name: comparisonName(o.previous) }),
      afterOverheadsCents: view.overheads !== 0 ? view.shopNet : null,
      afterLaborCents: view.profitAfterLabor,
    },
    waterfall: labelWaterfall(
      waterfall({
        revenue: view.revenue,
        etsyFees: view.etsyFees,
        labels: view.labels,
        unitCosts: view.unitCosts,
        refunds: view.refunds,
        adSpendCents: view.adSpendCents,
      }),
    ),
    tiles: {
      revenueCents: view.revenue,
      units: view.units,
      etsyFeesCents: view.etsyFees,
      etsyFeesPct: view.revenue > 0 ? Math.round((view.etsyFees * 1000) / view.revenue) / 10 : null,
      adSpendCents: view.adSpendCents,
      adEntries: view.shops.reduce((s, x) => s + x.adEntries.length, 0),
      roas: view.roas,
      breakEven: view.breakEvenRoas,
      roasHundredths: view.roasHundredths,
      breakEvenHundredths: view.breakEvenHundredths,
      status: view.status,
    },
    held: {
      heldCents: payouts.heldByEtsyCents,
      notPaidOut: payouts.notPaidOutCount,
      text: t('profit:s04.notPaidOut', { count: payouts.notPaidOutCount }),
      negative: payouts.shops.some((s) => s.heldNegative),
    },
    losing,
    noLosersText: losing.length === 0 && !empty ? t('profit:s04.noLosers', { period: periodLabel }) : null,
    shopRows: o.isAll
      ? view.shops.map((s) => ({
          shopId: s.shopId,
          name: names.get(s.shopId)?.name ?? '',
          color: names.get(s.shopId)?.color ?? null,
          listingsNetCents: s.listingsNet,
          roasHundredths: s.roasHundredths,
          breakEvenHundredths: s.breakEvenHundredths,
          status: s.status,
        }))
      : [],
    reminders: buildReminders(model, view, o),
  };
}

/** Text scale from which S-04 shows the hero + tiles before the reminder cards (B-109: iOS AX sizes start ≈ 1.6). */
export const REMINDERS_AFTER_HERO_SCALE = 1.6;

/** B-109: at very large text the reminder cards alone fill the first screen → numbers first, reminders below. */
export function remindersAfterHero(fontScale: number): boolean {
  return fontScale >= REMINDERS_AFTER_HERO_SCALE;
}
