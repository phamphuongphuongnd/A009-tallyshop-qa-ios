/**
 * SQLite schema (product.md §9). Money: INTEGER cents (`…_cents`). Rates: INTEGER basis points (`…_bp`, 6.5 % = 650).
 * Dates: ISO 'YYYY-MM-DD' (phone's local date); months 'YYYY-MM'; timestamps ISO 8601. Booleans: INTEGER 0/1.
 * Every business table has `shop_id` directly or through its parent; deleting a shop deletes everything under it
 * (repos/shops.ts `deleteShop`, foreign keys cascade as a safety net). Listing photos live in the document directory
 * at `listings/{id}.jpg` (src/files); the row stores that relative path.
 * Never add a buyer name / address / email column (product.md §1, §6).
 * Change → `npx drizzle-kit generate` (new SQL in drizzle/, bundled by drizzle/migrations.js, run at app start).
 * Keep this file free of `@/` imports: drizzle-kit loads it outside Metro.
 */
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const now = sql`(strftime('%Y-%m-%dT%H:%M:%SZ','now'))`;
const id = () => integer('id').primaryKey({ autoIncrement: true });
const bool = (name: string) => integer(name, { mode: 'boolean' });
const cents = (name: string) => integer(name);

/** The 6 shop colours of the design system (design/tallyshop: --shop-moss …). */
export type ShopColor = 'moss' | 'clay' | 'lake' | 'mustard' | 'plum' | 'slate';
export type OrderSource = 'manual' | 'csv';
export type DepositSource = 'manual' | 'csv';
export type ImportKind = 'order_items' | 'orders' | 'deposits';
/** One unreadable CSV row (S-14b "Row 14: Currency is EUR — …"). */
export interface ImportError {
  row: number;
  message: string;
}

// ---------------- Shops + fee schedules ----------------

export const shops = sqliteTable(
  'shops',
  {
    id: id(),
    name: text('name').notNull(),
    /** S-02 "Etsy shop URL or name" — only to recognise the shop. */
    etsyShop: text('etsy_shop'),
    color: text('color').$type<ShopColor>().notNull().default('moss'),
    /** Offsite Ads rate chosen on S-02 (1500 under $10k/yr, 1200 at $10k+). Copied into new fee schedule versions. */
    offsiteBp: integer('offsite_bp').notNull().default(1500),
    /** "Opted out": orders can't be flagged Offsite. */
    offsiteOptedOut: bool('offsite_opted_out').notNull().default(false),
    laborOn: bool('labor_on').notNull().default(false),
    laborRateCents: cents('labor_rate_cents').notNull().default(1800),
    /** Payouts count orders from this date (S-02 "Track payouts from"). */
    trackFrom: text('track_from').notNull(),
    /** Etsy balance on `track_from`; may be negative. */
    openingBalanceCents: cents('opening_balance_cents').notNull().default(0),
    archivedAt: text('archived_at'),
    sort: integer('sort').notNull().default(0),
    /** Loaded by "Explore with sample shops" (§8); removed in one tap. */
    isSample: bool('is_sample').notNull().default(false),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [index('shops_sort_idx').on(t.sort)],
);

export const feeSchedules = sqliteTable(
  'fee_schedules',
  {
    id: id(),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    /** null = "From the beginning" (every shop has exactly one such version). */
    effectiveFrom: text('effective_from'),
    txnBp: integer('txn_bp').notNull(),
    procBp: integer('proc_bp').notNull(),
    procFixedCents: cents('proc_fixed_cents').notNull(),
    renewalCents: cents('renewal_cents').notNull(),
    renewalOn: bool('renewal_on').notNull(),
    offsiteBp: integer('offsite_bp').notNull(),
    offsiteCapCents: cents('offsite_cap_cents').notNull(),
    refundTxn: bool('refund_txn').notNull(),
    refundProc: bool('refund_proc').notNull(),
    refundOffsite: bool('refund_offsite').notNull(),
    /** "US standard" / "Custom". */
    label: text('label').notNull(),
  },
  (t) => [index('fee_schedules_shop_idx').on(t.shopId, t.effectiveFrom)],
);

// ---------------- Listings ----------------

export const listings = sqliteTable(
  'listings',
  {
    id: id(),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Relative path `listings/{id}.jpg`, or null. */
    photoPath: text('photo_path'),
    /** Digits only, kept as text (CSV "Listing ID"). Unique within a shop. */
    etsyListingId: text('etsy_listing_id'),
    sku: text('sku'),
    /** Reference price (orders keep their own price). */
    priceCents: cents('price_cents').notNull().default(0),
    defaultLabelCents: cents('default_label_cents').notNull().default(0),
    laborMinutes: integer('labor_minutes'),
    /** Created by a CSV import without a unit cost (S-14c "Needs unit cost"). */
    needsCost: bool('needs_cost').notNull().default(false),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [
    index('listings_shop_idx').on(t.shopId),
    uniqueIndex('listings_shop_etsy_uq').on(t.shopId, t.etsyListingId).where(sql`etsy_listing_id IS NOT NULL`),
  ],
);

export const variations = sqliteTable(
  'variations',
  {
    id: id(),
    listingId: integer('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** A variation with orders can't be deleted, only renamed or hidden (S-08). */
    hidden: bool('hidden').notNull().default(false),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [index('variations_listing_idx').on(t.listingId)],
);

/**
 * Unit cost history (S-09). `variation_id` null = the listing's own cost; a variation without rows of its own uses the
 * listing's. `effective_from` null = "from the beginning". An order uses the latest version on or before its date.
 */
export const unitCosts = sqliteTable(
  'unit_costs',
  {
    id: id(),
    listingId: integer('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    variationId: integer('variation_id').references(() => variations.id, { onDelete: 'cascade' }),
    effectiveFrom: text('effective_from'),
    costCents: cents('cost_cents').notNull(),
  },
  (t) => [index('unit_costs_listing_idx').on(t.listingId, t.variationId, t.effectiveFrom)],
);

// ---------------- Orders ----------------

export const orders = sqliteTable(
  'orders',
  {
    id: id(),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    /** Etsy order number (digits, text). Unique within a shop when present. */
    etsyOrderId: text('etsy_order_id'),
    orderDate: text('order_date').notNull(),
    shippingCents: cents('shipping_cents').notNull().default(0),
    shippingDiscountCents: cents('shipping_discount_cents').notNull().default(0),
    /** Coupon / order-level discount (split over items by value). */
    couponCents: cents('coupon_cents').notNull().default(0),
    giftWrapCents: cents('gift_wrap_cents').notNull().default(0),
    salesTaxCents: cents('sales_tax_cents').notNull().default(0),
    offsite: bool('offsite').notNull().default(false),
    /** null = default label (largest of the order's listings, "est."). */
    labelCents: cents('label_cents'),
    labelOnEtsy: bool('label_on_etsy').notNull().default(true),
    /** Real processing fee from the Orders CSV ("Card Processing Fees"), else null = estimated. */
    procFeeActualCents: cents('proc_fee_actual_cents'),
    source: text('source').$type<OrderSource>().notNull().default('manual'),
    /** Changed by hand after a CSV import — a later import keeps these edits ("kept your edits"). */
    editedByUser: bool('edited_by_user').notNull().default(false),
    note: text('note'),
    importedAt: text('imported_at'),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [
    index('orders_shop_date_idx').on(t.shopId, t.orderDate),
    uniqueIndex('orders_shop_etsy_uq').on(t.shopId, t.etsyOrderId).where(sql`etsy_order_id IS NOT NULL`),
  ],
);

export const orderItems = sqliteTable(
  'order_items',
  {
    id: id(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    /** No cascade: a listing with orders can't be deleted (archive instead). */
    listingId: integer('listing_id')
      .notNull()
      .references(() => listings.id),
    variationId: integer('variation_id').references(() => variations.id),
    qty: integer('qty').notNull(),
    unitPriceCents: cents('unit_price_cents').notNull(),
    itemDiscountCents: cents('item_discount_cents').notNull().default(0),
    etsyTransactionId: text('etsy_transaction_id'),
  },
  (t) => [index('order_items_order_idx').on(t.orderId), index('order_items_listing_idx').on(t.listingId)],
);

/** At most one refund per order (S-12 "Edit refund" / "Remove refund"). */
export const refunds = sqliteTable(
  'refunds',
  {
    id: id(),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    refundDate: text('refund_date').notNull(),
    /** Full refund: follows the order's Revenue if the order is edited later. */
    full: bool('full').notNull().default(false),
    amountCents: cents('amount_cents').notNull(),
    /** Only with a full refund (S-13). */
    restockable: bool('restockable').notNull().default(false),
    returnLabelCents: cents('return_label_cents').notNull().default(0),
    returnLabelOnEtsy: bool('return_label_on_etsy').notNull().default(false),
  },
  (t) => [uniqueIndex('refunds_order_uq').on(t.orderId)],
);

// ---------------- Ads, overheads, deposits, imports ----------------

export const adEntries = sqliteTable(
  'ad_entries',
  {
    id: id(),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    /** null = whole shop (Estimated split). */
    listingId: integer('listing_id').references(() => listings.id, { onDelete: 'cascade' }),
    fromDate: text('from_date').notNull(),
    toDate: text('to_date').notNull(),
    spendCents: cents('spend_cents').notNull(),
    adRevenueCents: cents('ad_revenue_cents').notNull().default(0),
    adOrders: integer('ad_orders').notNull().default(0),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [index('ad_entries_shop_idx').on(t.shopId, t.fromDate), index('ad_entries_listing_idx').on(t.listingId)],
);

/**
 * Monthly shop costs (S-19). `repeats`: also every later month, through `end_month` when set (the month the seller
 * turned "Repeats monthly" off is the last one counted).
 */
export const overheads = sqliteTable(
  'overheads',
  {
    id: id(),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    month: text('month').notNull(),
    name: text('name').notNull(),
    amountCents: cents('amount_cents').notNull(),
    repeats: bool('repeats').notNull().default(false),
    endMonth: text('end_month'),
    /** Taken from the Etsy balance (counts in Held by Etsy). */
    chargedByEtsy: bool('charged_by_etsy').notNull().default(false),
  },
  (t) => [index('overheads_shop_idx').on(t.shopId, t.month)],
);

export const deposits = sqliteTable(
  'deposits',
  {
    id: id(),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    depositDate: text('deposit_date').notNull(),
    amountCents: cents('amount_cents').notNull(),
    note: text('note'),
    source: text('source').$type<DepositSource>().notNull().default('manual'),
    createdAt: text('created_at').notNull().default(now),
  },
  (t) => [index('deposits_shop_idx').on(t.shopId, t.depositDate)],
);

/** Import log (S-14d summary, history). */
export const imports = sqliteTable(
  'imports',
  {
    id: id(),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<ImportKind>().notNull(),
    fileName: text('file_name'),
    at: text('at').notNull().default(now),
    rows: integer('rows').notNull().default(0),
    created: integer('created').notNull().default(0),
    skipped: integer('skipped').notNull().default(0),
    updated: integer('updated').notNull().default(0),
    errors: text('errors', { mode: 'json' }).$type<ImportError[]>().notNull().default(sql`'[]'`),
  },
  (t) => [index('imports_shop_idx').on(t.shopId)],
);

/** App settings: one JSON value per key (repos/settings.ts). */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
