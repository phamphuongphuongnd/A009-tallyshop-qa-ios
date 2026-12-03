/**
 * S-11 Order editor (product.md §5): form values as typed (strings for money / numbers), a reducer for the screen, the
 * error rules with the exact messages, the "Discard changes?" dirty flag and the live summary through the engine.
 * Pure: database lookups come in through `OrderFormContext`; saving is in orderSave.ts.
 */
import { orderRevenueCents, type OrderInput, type OrderItemInput } from '@/db/repos/orders';
import { computeOrderDraft, type EngineModel, type Id, type Order, type OrderItem, type Refund } from '@/engine';
import { t } from '@/i18n';

import { centsToInput, formatUsd, isIsoDay, parseMoneyInput } from './format';

export interface ItemDraft {
  /** Stable key for the list row (not saved). */
  key: number;
  listingId: number | null;
  variationId: number | null;
  qty: string;
  unitPrice: string;
  itemDiscount: string;
}

export interface OrderFormValues {
  /** Required; asked first at All shops ("Which shop?"). */
  shopId: number | null;
  etsyOrderId: string;
  orderDate: string;
  items: ItemDraft[];
  shipping: string;
  shippingDiscount: string;
  coupon: string;
  giftWrap: string;
  salesTax: string;
  offsite: boolean;
  /** Empty = default label ("est. $7.40"). */
  labelCost: string;
  labelOnEtsy: boolean;
  note: string;
}

export type MoneyField = 'shipping' | 'shippingDiscount' | 'coupon' | 'giftWrap' | 'salesTax' | 'labelCost';
export type ItemField = 'listingId' | 'qty' | 'unitPrice' | 'itemDiscount';
/** Error keys: top-level fields, "items" (no item at all) and "items.<key>.<field>". */
export type OrderFieldKey = 'shopId' | 'etsyOrderId' | 'orderDate' | 'items' | MoneyField | 'note' | `items.${number}.${ItemField}`;
export type OrderFormErrors = Partial<Record<OrderFieldKey, string>>;

/** Order of the fields on screen: Save scrolls to the first one with an error (§5.0). */
export function fieldOrder(values: OrderFormValues): OrderFieldKey[] {
  const keys: OrderFieldKey[] = ['shopId', 'etsyOrderId', 'orderDate', 'items'];
  for (const it of values.items) for (const f of ['listingId', 'qty', 'unitPrice', 'itemDiscount'] as const) keys.push(`items.${it.key}.${f}`);
  keys.push('shipping', 'shippingDiscount', 'coupon', 'giftWrap', 'salesTax', 'labelCost', 'note');
  return keys;
}

export function firstErrorField(values: OrderFormValues, errors: OrderFormErrors): OrderFieldKey | undefined {
  return fieldOrder(values).find((k) => errors[k] !== undefined);
}

export const NOTE_MAX = 500;
export const QTY_MAX = 999;

let nextKey = 1;
const newKey = () => nextKey++;

export function emptyItem(): ItemDraft {
  return { key: newKey(), listingId: null, variationId: null, qty: '1', unitPrice: '', itemDiscount: '' };
}

/** A new order: today, one empty item, label bought on Etsy (§5 S-11 defaults). */
export function newOrderForm(o: { today: string; shopId: number | null }): OrderFormValues {
  return {
    shopId: o.shopId,
    etsyOrderId: '',
    orderDate: o.today,
    items: [emptyItem()],
    shipping: '',
    shippingDiscount: '',
    coupon: '',
    giftWrap: '',
    salesTax: '',
    offsite: false,
    labelCost: '',
    labelOnEtsy: true,
    note: '',
  };
}

const moneyText = (cents: number) => (cents === 0 ? '' : centsToInput(cents));

/** Edit: the saved order as form values. Zero amounts load as empty fields, so opening + Back is not "dirty" (A008 B-168). */
export function formFromOrder(o: {
  order: {
    shopId: number;
    etsyOrderId: string | null;
    orderDate: string;
    shippingCents: number;
    shippingDiscountCents: number;
    couponCents: number;
    giftWrapCents: number;
    salesTaxCents: number;
    offsite: boolean;
    labelCents: number | null;
    labelOnEtsy: boolean;
    note: string | null;
  };
  items: { listingId: number; variationId: number | null; qty: number; unitPriceCents: number; itemDiscountCents: number }[];
}): OrderFormValues {
  const ord = o.order;
  return {
    shopId: ord.shopId,
    etsyOrderId: ord.etsyOrderId ?? '',
    orderDate: ord.orderDate,
    items: o.items.map((it) => ({
      key: newKey(),
      listingId: it.listingId,
      variationId: it.variationId,
      qty: String(it.qty),
      unitPrice: centsToInput(it.unitPriceCents),
      itemDiscount: moneyText(it.itemDiscountCents),
    })),
    shipping: moneyText(ord.shippingCents),
    shippingDiscount: moneyText(ord.shippingDiscountCents),
    coupon: moneyText(ord.couponCents),
    giftWrap: moneyText(ord.giftWrapCents),
    salesTax: moneyText(ord.salesTaxCents),
    offsite: ord.offsite,
    labelCost: ord.labelCents === null ? '' : centsToInput(ord.labelCents),
    labelOnEtsy: ord.labelOnEtsy,
    note: ord.note ?? '',
  };
}

// ---------------- reducer ----------------

export type OrderFormAction =
  | { type: 'set'; field: Exclude<keyof OrderFormValues, 'items' | 'shopId' | 'offsite'>; value: string | boolean }
  | { type: 'setOffsite'; value: boolean; optedOut: boolean }
  | { type: 'setShop'; shopId: number; optedOut: boolean }
  | { type: 'setItem'; key: number; field: 'qty' | 'unitPrice' | 'itemDiscount'; value: string }
  | { type: 'chooseListing'; key: number; listingId: number; priceCents: number }
  | { type: 'chooseVariation'; key: number; variationId: number | null }
  | { type: 'addItem' }
  | { type: 'removeItem'; key: number }
  | { type: 'reset'; values: OrderFormValues };

export function orderFormReducer(v: OrderFormValues, a: OrderFormAction): OrderFormValues {
  switch (a.type) {
    case 'set':
      return { ...v, [a.field]: a.value };
    case 'setOffsite':
      // Disabled switch when the shop opted out of Offsite Ads.
      return { ...v, offsite: a.optedOut ? false : a.value };
    case 'setShop':
      if (a.shopId === v.shopId) return { ...v, offsite: a.optedOut ? false : v.offsite };
      // Listings belong to a shop: another shop clears the chosen listings.
      return {
        ...v,
        shopId: a.shopId,
        offsite: a.optedOut ? false : v.offsite,
        items: v.items.map((it) => ({ ...it, listingId: null, variationId: null })),
      };
    case 'setItem':
      return { ...v, items: v.items.map((it) => (it.key === a.key ? { ...it, [a.field]: a.value } : it)) };
    case 'chooseListing':
      // "Unit price ($, điền sẵn giá listing)"; a new listing has its own variations.
      return {
        ...v,
        items: v.items.map((it) =>
          it.key === a.key
            ? { ...it, listingId: a.listingId, variationId: it.listingId === a.listingId ? it.variationId : null, unitPrice: centsToInput(a.priceCents) }
            : it,
        ),
      };
    case 'chooseVariation':
      return { ...v, items: v.items.map((it) => (it.key === a.key ? { ...it, variationId: a.variationId } : it)) };
    case 'addItem':
      return { ...v, items: [...v.items, emptyItem()] };
    case 'removeItem':
      // "Xoá dòng (không xoá dòng cuối)".
      if (v.items.length <= 1) return v;
      return { ...v, items: v.items.filter((it) => it.key !== a.key) };
    case 'reset':
      return a.values;
  }
}

/** The Offsite switch is disabled when the shop opted out (§5 S-11). */
export const offsiteDisabled = (shop: { offsiteOptedOut: boolean } | null | undefined) => !!shop?.offsiteOptedOut;

// ---------------- dirty flag ----------------

const OPTIONAL_MONEY = ['shipping', 'shippingDiscount', 'coupon', 'giftWrap', 'salesTax'] as const;

/** Values compared by meaning: "" = "0.00" for optional amounts, "12.5" = "12.50", spaces ignored. */
function normalized(v: OrderFormValues) {
  const money = (s: string, emptyIsZero: boolean) => {
    const p = parseMoneyInput(s);
    if (!p.ok) return `?${s.trim()}`;
    return p.cents ?? (emptyIsZero ? 0 : null);
  };
  return {
    shopId: v.shopId,
    etsyOrderId: v.etsyOrderId.trim().replace(/^#/, ''),
    orderDate: v.orderDate,
    items: v.items.map((it) => [it.listingId, it.variationId, it.qty.trim(), money(it.unitPrice, false), money(it.itemDiscount, true)]),
    ...Object.fromEntries(OPTIONAL_MONEY.map((k) => [k, money(v[k], true)])),
    offsite: v.offsite,
    labelCost: money(v.labelCost, false),
    labelOnEtsy: v.labelOnEtsy,
    note: v.note.trim(),
  };
}

/** "Discard changes?" only when something really changed since the form opened. */
export function isOrderFormDirty(values: OrderFormValues, initial: OrderFormValues): boolean {
  return JSON.stringify(normalized(values)) !== JSON.stringify(normalized(initial));
}

// ---------------- validation ----------------

export interface OrderFormContext {
  today: string;
  /** Editing: the order's id (the duplicate check skips it). */
  orderId?: number;
  /** Another order of the shop with this Etsy number → its id ("Order #3416 is already in Tallyshop." [Open it]). */
  findDuplicate?: (shopId: number, etsyOrderId: string, exceptId?: number) => number | undefined;
}

export interface OrderFormCheck {
  errors: OrderFormErrors;
  /** Set with the "already in Tallyshop" error: the order [Open it] goes to. */
  duplicateOrderId?: number;
}

const isBlankItem = (it: ItemDraft) => it.listingId === null && it.unitPrice.trim() === '' && it.itemDiscount.trim() === '' && (it.qty.trim() === '' || it.qty.trim() === '1');

/** The order number as saved: digits only, "#3416" accepted. */
export const cleanOrderNumber = (s: string) => s.trim().replace(/^#/, '').trim();

function qtyOf(s: string): number | null {
  const q = s.trim();
  if (!/^\d+$/.test(q)) return null;
  const n = Number(q);
  return n >= 1 && n <= QTY_MAX ? n : null;
}

/**
 * Every rule of S-11, with the product.md wording. Checked on leaving a field and on Save (the screen shows the errors
 * of touched fields while typing, all of them after Save).
 */
export function validateOrderForm(v: OrderFormValues, ctx: OrderFormContext): OrderFormCheck {
  const errors: OrderFormErrors = {};
  let duplicateOrderId: number | undefined;
  const amountError = t('orders:s11.errors.amount');

  if (v.shopId === null) errors.shopId = t('orders:s11.errors.chooseShop');

  const num = cleanOrderNumber(v.etsyOrderId);
  if (num !== '') {
    if (!/^\d+$/.test(num)) errors.etsyOrderId = t('orders:s11.errors.orderNumber');
    else if (v.shopId !== null && ctx.findDuplicate) {
      const dup = ctx.findDuplicate(v.shopId, num, ctx.orderId);
      if (dup !== undefined) {
        errors.etsyOrderId = t('orders:s11.errors.orderTaken', { number: num });
        duplicateOrderId = dup;
      }
    }
  }

  if (v.orderDate.trim() === '' || !isIsoDay(v.orderDate)) errors.orderDate = t('orders:s11.errors.dateRequired');
  else if (v.orderDate > ctx.today) errors.orderDate = t('orders:s11.errors.dateFuture');

  const filled = v.items.filter((it) => !isBlankItem(it));
  if (filled.length === 0) errors.items = t('orders:s11.errors.noItems');
  let itemsTotal = 0;
  for (const it of filled) {
    const k = it.key;
    if (it.listingId === null) errors[`items.${k}.listingId`] = t('orders:s11.errors.chooseListing');
    const qty = qtyOf(it.qty);
    if (qty === null) errors[`items.${k}.qty`] = t('orders:s11.errors.qty');
    const price = parseMoneyInput(it.unitPrice);
    if (!price.ok) errors[`items.${k}.unitPrice`] = amountError;
    else if (price.cents === null) errors[`items.${k}.unitPrice`] = t('orders:s11.errors.priceRequired');
    const disc = parseMoneyInput(it.itemDiscount);
    if (!disc.ok) errors[`items.${k}.itemDiscount`] = amountError;
    const gross = qty !== null && price.ok && price.cents !== null ? qty * price.cents : null;
    const d = disc.ok ? (disc.cents ?? 0) : 0;
    if (gross !== null && d > gross) errors[`items.${k}.itemDiscount`] = t('orders:s11.errors.discountTooBig');
    if (gross !== null) itemsTotal += gross - Math.min(d, gross);
  }

  const money: Partial<Record<MoneyField, number>> = {};
  for (const f of ['shipping', 'shippingDiscount', 'coupon', 'giftWrap', 'salesTax', 'labelCost'] as const) {
    const p = parseMoneyInput(v[f]);
    if (!p.ok) errors[f] = amountError;
    else money[f] = p.cents ?? 0;
  }
  if (errors.shippingDiscount === undefined && errors.shipping === undefined && (money.shippingDiscount ?? 0) > (money.shipping ?? 0)) {
    errors.shippingDiscount = t('orders:s11.errors.shippingDiscountTooBig');
  }
  // "Coupon / order discount ($, ≤ tổng món)": the items after their own discounts.
  if (errors.coupon === undefined && (money.coupon ?? 0) > itemsTotal && filled.length > 0) errors.coupon = t('orders:s11.errors.discountTooBig');

  if (v.note.trim().length > NOTE_MAX) errors.note = t('orders:s11.errors.noteTooLong');

  return { errors, duplicateOrderId };
}

export const hasErrors = (e: OrderFormErrors) => Object.keys(e).length > 0;

const cents = (s: string) => {
  const p = parseMoneyInput(s);
  return p.ok ? (p.cents ?? 0) : 0;
};

/** Valid values → the repository's input (call after `validateOrderForm` found nothing). */
export function toOrderInput(v: OrderFormValues, shop: { id: number; offsiteOptedOut: boolean }): OrderInput {
  const items: OrderItemInput[] = v.items
    .filter((it) => !isBlankItem(it) && it.listingId !== null)
    .map((it) => ({
      listingId: it.listingId as number,
      variationId: it.variationId,
      qty: qtyOf(it.qty) ?? 1,
      unitPriceCents: cents(it.unitPrice),
      itemDiscountCents: cents(it.itemDiscount),
    }));
  const label = parseMoneyInput(v.labelCost);
  const num = cleanOrderNumber(v.etsyOrderId);
  const note = v.note.trim();
  return {
    shopId: shop.id,
    etsyOrderId: num === '' ? null : num,
    orderDate: v.orderDate,
    items,
    shippingCents: cents(v.shipping),
    shippingDiscountCents: cents(v.shippingDiscount),
    couponCents: cents(v.coupon),
    giftWrapCents: cents(v.giftWrap),
    salesTaxCents: cents(v.salesTax),
    offsite: shop.offsiteOptedOut ? false : v.offsite,
    labelCents: label.ok && label.cents !== null ? label.cents : null,
    labelOnEtsy: v.labelOnEtsy,
    note: note === '' ? null : note,
  };
}

// ---------------- live summary ----------------

export interface OrderSummary {
  revenueCents: number;
  etsyFeesCents: number;
  transactionCents: number;
  processingCents: number;
  /** false = "from Etsy" (an imported order keeps the real fee). */
  processingEstimated: boolean;
  renewalCents: number;
  offsiteCents: number;
  labelCents: number;
  labelEstimated: boolean;
  unitCostCents: number;
  costMissing: boolean;
  profitBeforeAdsCents: number;
  estimatedPayoutCents: number;
  /** Placeholder of the label field: "est. $7.40" (largest default label of the chosen listings). */
  labelPlaceholder: string;
  /** An amount is wrong (discount > price, "12..5"…): the numbers would mean nothing → the summary shows "—" (B-18). */
  invalid: boolean;
}

/** Errors that make the summary's numbers meaningless: any amount of the order or of an item. */
const AMOUNT_ERROR = /^(shipping|shippingDiscount|coupon|giftWrap|salesTax|labelCost|items\.[^.]+\.(unitPrice|itemDiscount|qty))$/;
export const hasAmountError = (errors: OrderFormErrors | undefined) => Object.keys(errors ?? {}).some((k) => AMOUNT_ERROR.test(k));

export interface SummaryContext {
  today: string;
  /** Editing: the saved order's id, real processing fee and refunds (a full refund follows the new Revenue). */
  orderId?: number;
  procFeeActualCents?: number | null;
  refunds?: (Refund & { full?: boolean })[];
}

/**
 * Sticky summary at the bottom of S-11: the order as typed so far, through the engine (§3.3). Rows still being typed
 * count with what is valid; invalid amounts count as 0. Null until a shop is chosen.
 */
export function orderFormSummary(model: EngineModel, v: OrderFormValues, ctx: SummaryContext, errors?: OrderFormErrors): OrderSummary | null {
  if (v.shopId === null) return null;
  const shop = model.shopById.get(v.shopId);
  const input = toOrderInput(
    { ...v, orderDate: isIsoDay(v.orderDate) ? v.orderDate : ctx.today, items: v.items.filter((it) => it.listingId !== null && qtyOf(it.qty) !== null) },
    { id: v.shopId, offsiteOptedOut: !!shop?.offsiteOptedOut },
  );
  const id: Id = ctx.orderId ?? -1;
  const order: Order = {
    id,
    shopId: v.shopId,
    etsyOrderId: input.etsyOrderId,
    orderDate: input.orderDate,
    shippingCents: input.shippingCents ?? 0,
    shippingDiscountCents: input.shippingDiscountCents ?? 0,
    couponCents: input.couponCents ?? 0,
    giftWrapCents: input.giftWrapCents ?? 0,
    salesTaxCents: input.salesTaxCents ?? 0,
    offsite: !!input.offsite,
    labelCents: input.labelCents ?? null,
    labelOnEtsy: input.labelOnEtsy ?? true,
    procFeeActualCents: ctx.procFeeActualCents ?? null,
  };
  const items: OrderItem[] = input.items.map((it, i) => ({
    id: `draft-${i}`,
    orderId: id,
    listingId: it.listingId,
    variationId: it.variationId ?? null,
    qty: it.qty,
    unitPriceCents: it.unitPriceCents,
    itemDiscountCents: it.itemDiscountCents ?? 0,
  }));
  const revenue = orderRevenueCents(input);
  const refunds = (ctx.refunds ?? []).map((r) => (r.full ? { ...r, amountCents: revenue } : r));
  const r = computeOrderDraft(model, order, items, refunds);

  let est = 0;
  for (const it of items) est = Math.max(est, model.listingById.get(it.listingId)?.defaultLabelCents ?? 0);
  return {
    revenueCents: r.revenue,
    etsyFeesCents: r.etsyFees,
    transactionCents: r.txnFee,
    processingCents: r.procFee,
    processingEstimated: r.procFeeEstimated,
    renewalCents: r.renewalFee,
    offsiteCents: r.offsiteFee,
    labelCents: r.label,
    labelEstimated: r.labelEstimated,
    unitCostCents: r.unitCost,
    costMissing: r.costMissing,
    profitBeforeAdsCents: r.profitBeforeAds,
    estimatedPayoutCents: r.estimatedPayout,
    labelPlaceholder: t('orders:s11.fields.labelPlaceholder', { amount: formatUsd(est) }),
    invalid: hasAmountError(errors) || r.revenue < 0,
  };
}
