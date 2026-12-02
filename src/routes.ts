import type { Href } from 'expo-router';

/**
 * Every link between screens goes through these builders — never a hand-written path in a screen.
 * Owner: 1A / coordinator. A Phase 2 session that needs a new route or param asks the coordinator; the folders under
 * app/ follow PLAN.md Phase 2 (table: docs/ROUTES.md). Scheme for deep links: `tallyshop://` + the same path.
 *
 * Ids are SQLite row ids. Query values are strings in the screen (`useLocalSearchParams`); parse with `parseId`.
 * The selected shop (or All shops) and the period are app state (2C, src/state/shopAndPeriod*), not route params;
 * `shopId` below only preselects a shop for a "new …" form opened from All shops or from a shop's own screen.
 */
export type Id = number | string;

/** S-06 filter chips (product.md S-06). */
export type ListingFilter = 'all' | 'losing' | 'below_break_even' | 'no_ads' | 'archived' | 'needs_cost';

/** S-10 filter chips (product.md S-10). */
export type OrderFilter = 'all' | 'offsite' | 'refunded' | 'estimated_label' | 'held';

/** S-14a: the three Etsy CSV files (product.md §6). */
export type ImportKind = 'order_items' | 'orders' | 'deposits';

type Query = Record<string, string | number | boolean | undefined>;

function withQuery(path: string, query?: Query): Href {
  const parts = Object.entries(query ?? {})
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return (parts.length ? `${path}?${parts.join('&')}` : path) as Href;
}

const seg = (id: Id) => encodeURIComponent(String(id));

export const routes = {
  // ── Tabs (product.md §4) ──────────────────────────────────────────────
  /** S-04 Overview — tab 1, also the app's home `/` (2C). */
  overview: () => '/' as Href,
  /** S-06 Listings — tab 2 (2A). Overview "See all" opens it filtered on `losing`. */
  listings: (opts?: { filter?: ListingFilter }) => withQuery('/listings', { filter: opts?.filter }),
  /** S-10 Orders — tab 3 (2B). Listing detail "See all" opens it filtered on one listing. */
  orders: (opts?: { filter?: OrderFilter; listingId?: Id }) =>
    withQuery('/orders', { filter: opts?.filter, listingId: opts?.listingId }),
  /** S-15 Ads — tab 4 (2C). */
  ads: () => '/ads' as Href,
  /** S-17 Payouts — tab 5 (2D). */
  payouts: () => '/payouts' as Href,

  // ── 2E: onboarding ────────────────────────────────────────────────────
  /** S-01 Onboarding. */
  onboarding: () => '/onboarding' as Href,

  // ── 2A: shops, listings, fee schedule, overheads ─────────────────────
  /** S-02 Shop editor — create. `first` = the full-screen first shop right after onboarding. */
  shopNew: (opts?: { first?: boolean }) => withQuery('/shops/new', { first: opts?.first ? 1 : undefined }),
  /** S-02 Shop editor — edit (sheet). */
  shopEdit: (shopId: Id) => `/shops/${seg(shopId)}/edit` as Href,
  /** S-02a Manage shops (list, reorder, archived) — S-03 "Manage shops" and Settings › Shops. */
  shops: () => '/shops' as Href,
  /** S-03 Shop switcher (sheet). */
  shopSwitcher: () => '/shops/switch' as Href,
  /** S-07 Listing detail. */
  listing: (listingId: Id) => `/listings/${seg(listingId)}` as Href,
  /** S-08 Listing editor — create. */
  listingNew: (opts?: { shopId?: Id }) => withQuery('/listings/new', { shopId: opts?.shopId }),
  /** S-08 Listing editor — edit. */
  listingEdit: (listingId: Id) => `/listings/${seg(listingId)}/edit` as Href,
  /** S-09 Unit cost history (sheet) — the listing's own costs, or one variation's override. */
  unitCosts: (listingId: Id, opts?: { variationId?: Id }) =>
    withQuery(`/listings/${seg(listingId)}/costs`, { variationId: opts?.variationId }),
  /** S-20 Fee schedule versions of one shop. */
  feeSchedules: (shopId: Id) => withQuery('/settings/fees', { shopId }),
  /** S-20a Fee schedule editor — new version from a date. */
  feeScheduleNew: (shopId: Id) => withQuery('/settings/fees/new', { shopId }),
  /** S-20a Fee schedule editor — edit one version. */
  feeScheduleEdit: (scheduleId: Id) => `/settings/fees/${seg(scheduleId)}` as Href,
  /** S-19 Overheads (by month). */
  overheads: (opts?: { shopId?: Id }) => withQuery('/settings/overheads', { shopId: opts?.shopId }),
  /** S-19a Overhead editor (sheet) — create, optionally in a month (`YYYY-MM`). */
  overheadNew: (opts?: { shopId?: Id; month?: string }) =>
    withQuery('/settings/overheads/new', { shopId: opts?.shopId, month: opts?.month }),
  /** S-19a Overhead editor (sheet) — edit. */
  overheadEdit: (overheadId: Id) => `/settings/overheads/${seg(overheadId)}` as Href,

  // ── 2B: orders, refunds, CSV import ───────────────────────────────────
  /** S-12 Order detail. */
  order: (orderId: Id) => `/orders/${seg(orderId)}` as Href,
  /** S-11 Order editor — create. */
  orderNew: (opts?: { shopId?: Id }) => withQuery('/orders/new', { shopId: opts?.shopId }),
  /** S-11 Order editor — edit. */
  orderEdit: (orderId: Id) => `/orders/${seg(orderId)}/edit` as Href,
  /** S-13 Refund (sheet). */
  refund: (orderId: Id) => `/orders/${seg(orderId)}/refund` as Href,
  /** S-14a Import CSV — choose file (optionally preselecting the kind / shop). */
  importStart: (opts?: { kind?: ImportKind; shopId?: Id }) =>
    withQuery('/import', { kind: opts?.kind, shopId: opts?.shopId }),
  /** S-14b Import CSV — preview (the parsed file lives in the import session state, 2B). */
  importPreview: () => '/import/preview' as Href,
  /** S-14c Import CSV — match listings. */
  importMatch: () => '/import/match' as Href,
  /** S-14d Import CSV — done. */
  importDone: () => '/import/done' as Href,

  // ── 2C: period, ads ───────────────────────────────────────────────────
  /** S-05 Period picker (sheet). */
  period: () => '/period' as Href,
  /** S-16 Ad spend editor — create (weekly reminder opens it; Listing detail prefills the listing). */
  adSpendNew: (opts?: { shopId?: Id; listingId?: Id; from?: string; to?: string }) =>
    withQuery('/ads/new', { shopId: opts?.shopId, listingId: opts?.listingId, from: opts?.from, to: opts?.to }),
  /** S-16 Ad spend editor — edit. */
  adSpendEdit: (adEntryId: Id) => `/ads/${seg(adEntryId)}/edit` as Href,

  // ── 2D: payouts, reports ──────────────────────────────────────────────
  /** S-18 Deposit editor (sheet) — create. */
  depositNew: (opts?: { shopId?: Id }) => withQuery('/payouts/deposits/new', { shopId: opts?.shopId }),
  /** S-18 Deposit editor (sheet) — edit. */
  depositEdit: (depositId: Id) => `/payouts/deposits/${seg(depositId)}` as Href,
  /** S-21 Reports. */
  reports: () => '/reports' as Href,

  // ── 2E: settings, guide ───────────────────────────────────────────────
  /** S-22 Settings (⚙ in every tab header). */
  settings: () => '/settings' as Href,
  /** S-23 Backup & restore (backup reminder opens it). */
  backup: () => '/settings/backup' as Href,
  /** S-24 App lock. */
  appLock: () => '/settings/app-lock' as Href,
  /** S-26 Legal & privacy. */
  legal: () => '/settings/legal' as Href,
  /** S-27 Delete all data. */
  deleteAll: () => '/settings/delete-all' as Href,
  /** S-25 Guide (article list). */
  guide: () => '/guide' as Href,
  /** S-25a one Guide article (other screens link straight to the article they explain). */
  guideArticle: (slug: string) => `/guide/${seg(slug)}` as Href,

  // ── 1D ────────────────────────────────────────────────────────────────
  /** UI kit gallery (dev builds only). */
  gallery: () => '/dev/gallery' as Href,
} as const;

/** Route param → row id. Returns null for "new", missing or malformed values. */
export function parseId(value: string | string[] | undefined): number | null {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
