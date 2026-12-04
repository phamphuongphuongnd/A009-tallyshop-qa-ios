/**
 * S-14b preview and S-14c matching (product.md §5, §6). Reads what the shop already has from the database and runs
 * 1B's pure checks: new / already in Tallyshop / updated / kept your edits / not in Tallyshop yet / rows that can't be
 * read, and the item names no listing matched. Nothing is written here (importRun.ts writes).
 */
import {
  buildListingMatcher,
  classifyDeposits,
  classifyItemsOrders,
  classifyOrderRows,
  normalizeName,
  summarizeImport,
  unmatchedItemNames,
  type Classified,
  type CsvDepositRow,
  type CsvItemsOrder,
  type CsvKind,
  type CsvOrderRow,
  type CsvRowError,
  type ExistingOrder,
  type ImportSummary,
  type UnmatchedItemName,
} from '@/csv';
import { listDeposits } from '@/db/repos/entries';
import { listListings } from '@/db/repos/listings';
import { listOrdersByEtsyIds, listOrdersFull } from '@/db/repos/orders';
import type { AppDb } from '@/db/types';
import { formatMonth } from '@/features/orders/format';
import { t } from '@/i18n';

import type { CsvRead } from './csvFiles';

export interface PreviewLine {
  key: 'new' | 'duplicate' | 'updated' | 'keptEdits' | 'notInApp' | 'errorRows';
  count: number;
  text: string;
}

/** An item name no listing matched (S-14c row). `key` identifies it in the seller's choices. */
export interface UnmatchedRow extends UnmatchedItemName {
  key: string;
}

/** S-14c choice for one unmatched name: "Create new listing" (default) or "Match to…" an existing listing. */
export type MatchChoice = { kind: 'create' } | { kind: 'match'; listingId: number };

interface PreviewBase {
  shopId: number;
  fileName: string | null;
  rowCount: number;
  /** "Order Items · Nov 2026 · 22 rows" */
  header: string;
  /** Card title "Order Items · Nov 2026" and "22 rows" (mockup S-14b). */
  title: string;
  rowsText: string;
  summary: ImportSummary;
  /** S-14b count lines with something in them. */
  lines: PreviewLine[];
  /** "Row 14: Currency is EUR — only USD shops are supported." (one per problem). */
  errors: CsvRowError[];
  /** Buyer columns found and dropped ("Buyer names and addresses are ignored and never saved."). */
  ignoredColumns: string[];
  /** Anything to write: false → "Nothing new to import from this file." */
  canImport: boolean;
}

export interface OrderItemsPreview extends PreviewBase {
  kind: 'orderItems';
  classified: Classified<CsvItemsOrder>[];
  /** S-14c rows (only names used by orders that will be created or updated). Empty → skip S-14c. */
  unmatched: UnmatchedRow[];
}

export interface OrdersPreview extends PreviewBase {
  kind: 'orders';
  classified: Classified<CsvOrderRow>[];
}

export interface DepositsPreview extends PreviewBase {
  kind: 'deposits';
  classified: Classified<CsvDepositRow>[];
}

export type ImportPreview = OrderItemsPreview | OrdersPreview | DepositsPreview;

/**
 * What the shop already has, in 1B's shape (duplicate key = (shop, Etsy order id)). With `numbers` (the file's order
 * ids) only those orders are read — a file against 20,000 saved orders reads ~1,000, not all of them.
 */
export function existingOrders(db: AppDb, shopId: number, numbers?: readonly string[]): ExistingOrder[] {
  const out: ExistingOrder[] = [];
  for (const o of numbers ? listOrdersByEtsyIds(db, shopId, numbers) : listOrdersFull(db, { shopIds: [shopId] })) {
    if (!o.order.etsyOrderId) continue;
    out.push({
      id: o.order.id,
      etsyOrderId: o.order.etsyOrderId,
      editedByUser: o.order.editedByUser,
      shippingCents: o.order.shippingCents,
      shippingDiscountCents: o.order.shippingDiscountCents,
      salesTaxCents: o.order.salesTaxCents,
      procFeeActualCents: o.order.procFeeActualCents,
      refundCents: o.refund?.amountCents ?? 0,
      items: o.items.map((i) => ({ qty: i.qty, unitPriceCents: i.unitPriceCents, itemDiscountCents: i.itemDiscountCents, etsyTransactionId: i.etsyTransactionId })),
    });
  }
  return out;
}

/** Listings of the shop for matching: archived ones too (old orders), active ones win (1B). */
export function shopListingMatcher(db: AppDb, shopId: number) {
  return buildListingMatcher(listListings(db, { shopIds: [shopId], includeArchived: true }));
}

/** S-14c key of an unmatched name: Etsy listing id, else the name (as 1B groups them). */
export const unmatchedKey = (u: { etsyListingId: string | null; itemName: string }) => u.etsyListingId?.trim() || normalizeName(u.itemName);

/** "Nov 2026", "Oct – Nov 2026", "Dec 2025 – Jan 2026"; null without dates. */
export function monthRange(dates: readonly string[]): string | null {
  if (dates.length === 0) return null;
  let lo = dates[0];
  let hi = dates[0];
  for (const d of dates) {
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  const a = formatMonth(lo);
  const b = formatMonth(hi);
  if (a === b) return a;
  return lo.slice(0, 4) === hi.slice(0, 4) ? `${a.slice(0, 3)} – ${b}` : `${a} – ${b}`;
}

const distinctRows = (errors: readonly CsvRowError[]) => new Set(errors.map((e) => e.rowNumber)).size;

function header(kind: CsvKind, rowCount: number, dates: string[]) {
  const type = t(`orders:s14a.kinds.${kind}`);
  const rows = t('orders:s14b.rows', { count: rowCount });
  const range = monthRange(dates);
  return {
    header: range ? t('orders:s14b.header', { type, range, rows }) : `${type} · ${rows}`,
    title: range ? `${type} · ${range}` : type,
    rowsText: rows,
  };
}

function lines(kind: CsvKind, s: ImportSummary): PreviewLine[] {
  const out: PreviewLine[] = [];
  const add = (key: PreviewLine['key'], count: number, text: string) => {
    if (count > 0) out.push({ key, count, text });
  };
  if (kind === 'deposits') add('new', s.new, t('orders:s14b.newDeposits', { count: s.new }));
  else add('new', s.new, t('orders:s14b.new', { count: s.new }));
  add('duplicate', s.duplicate, t('orders:s14b.duplicate', { count: s.duplicate }));
  add('updated', s.updated, kind === 'orders' ? t('orders:s14b.updated', { count: s.updated }) : t('orders:s14b.updatedItems', { count: s.updated }));
  add('keptEdits', s.keptUserEdits, t('orders:s14b.keptEdits', { count: s.keptUserEdits }));
  add('notInApp', s.notInApp, t('orders:s14b.notInApp', { count: s.notInApp }));
  add('errorRows', s.errorRows, t('orders:s14b.errorRows', { count: s.errorRows }));
  return out;
}

/** S-14b for a parsed file and one shop (at All shops the screen asks "Which shop?" first: `shopId` is required). */
export function buildImportPreview(db: AppDb, o: { shopId: number; fileName: string | null; read: CsvRead }): ImportPreview {
  const { read, shopId, fileName } = o;
  const errorRows = distinctRows(read.errors);
  const base = { shopId, fileName, rowCount: read.rowCount, errors: read.errors, ignoredColumns: read.ignoredColumns };

  if (read.kind === 'deposits') {
    const classified = classifyDeposits(read.deposits, listDeposits(db, { shopIds: [shopId] }));
    const summary = summarizeImport(read.rowCount, classified, errorRows);
    return {
      ...base,
      kind: 'deposits',
      classified,
      summary,
      ...header('deposits', read.rowCount, read.deposits.map((d) => d.depositDate)),
      lines: lines('deposits', summary),
      canImport: summary.new > 0,
    };
  }

  const existing = existingOrders(db, shopId, read.orders.map((r) => r.etsyOrderId));
  if (read.kind === 'orders') {
    const classified = classifyOrderRows(read.orders, existing);
    const summary = summarizeImport(read.rowCount, classified, errorRows);
    return {
      ...base,
      kind: 'orders',
      classified,
      summary,
      ...header('orders', read.rowCount, read.orders.map((r) => r.orderDate)),
      lines: lines('orders', summary),
      canImport: summary.updated > 0,
    };
  }

  const classified = classifyItemsOrders(read.orders, existing);
  const summary = summarizeImport(read.rowCount, classified, errorRows);
  const toWrite = classified.filter((c) => c.status === 'new' || c.status === 'updated').map((c) => c.row);
  const unmatched = unmatchedItemNames(toWrite, shopListingMatcher(db, shopId)).map((u) => ({ ...u, key: unmatchedKey(u) }));
  return {
    ...base,
    kind: 'orderItems',
    classified,
    summary,
    unmatched,
    ...header('orderItems', read.rowCount, read.orders.map((r) => r.orderDate)),
    lines: lines('orderItems', summary),
    canImport: summary.new + summary.updated > 0,
  };
}

/** S-14c starts with "Create new listing" for every name. */
export function defaultChoices(p: ImportPreview): Record<string, MatchChoice> {
  if (p.kind !== 'orderItems') return {};
  return Object.fromEntries(p.unmatched.map((u) => [u.key, { kind: 'create' } as MatchChoice]));
}

/** S-14c needed: Order Items with names no listing matched. */
export const needsMatching = (p: ImportPreview) => p.kind === 'orderItems' && p.unmatched.length > 0;
