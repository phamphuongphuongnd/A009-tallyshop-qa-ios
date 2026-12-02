/**
 * S-11 with the database: open an order for editing, the listing picker (search + variations), duplicate check and
 * "Save order". Each save is one repository call = one transaction (no transaction opened here: A008 B-53).
 */
import { listListings, listVariations, getListing } from '@/db/repos/listings';
import { createOrder, findOrderByEtsyId, getOrderFull, updateOrder } from '@/db/repos/orders';
import { getShop } from '@/db/repos/shops';
import { RepoError, type AppDb, type Listing, type Variation } from '@/db/types';
import { normalizeName } from '@/csv';
import type { Refund } from '@/engine';
import { t } from '@/i18n';

import {
  firstErrorField,
  formFromOrder,
  hasErrors,
  toOrderInput,
  validateOrderForm,
  type OrderFieldKey,
  type OrderFormErrors,
  type OrderFormValues,
  type SummaryContext,
} from './orderForm';

/** Duplicate check for the form: another order of the shop with this Etsy number. */
export function findDuplicateOrder(db: AppDb, shopId: number, etsyOrderId: string, exceptId?: number): number | undefined {
  const o = findOrderByEtsyId(db, shopId, etsyOrderId);
  return o && o.id !== exceptId ? o.id : undefined;
}

export interface EditOrderData {
  values: OrderFormValues;
  /** For the live summary: real processing fee and saved refund. */
  summary: SummaryContext;
}

/** S-12 "Edit" → S-11 with the saved order; undefined when it no longer exists. */
export function loadOrderForEdit(db: AppDb, orderId: number, today: string): EditOrderData | undefined {
  const full = getOrderFull(db, orderId);
  if (!full) return undefined;
  const refunds: (Refund & { full: boolean })[] = full.refund
    ? [
        {
          id: full.refund.id,
          orderId,
          refundDate: full.refund.refundDate,
          amountCents: full.refund.amountCents,
          restockable: full.refund.restockable,
          returnLabelCents: full.refund.returnLabelCents,
          returnLabelOnEtsy: full.refund.returnLabelOnEtsy,
          full: full.refund.full,
        },
      ]
    : [];
  return {
    values: formFromOrder(full),
    summary: { today, orderId, procFeeActualCents: full.order.procFeeActualCents, refunds },
  };
}

export type SaveOrderResult =
  | { ok: true; orderId: number }
  | { ok: false; errors: OrderFormErrors; firstError?: OrderFieldKey; duplicateOrderId?: number };

/** "Save order": validate, then create or update (edit marks the order "edited by you": a later CSV keeps it). */
export function saveOrderForm(db: AppDb, values: OrderFormValues, o: { today: string; orderId?: number }): SaveOrderResult {
  const check = validateOrderForm(values, {
    today: o.today,
    orderId: o.orderId,
    findDuplicate: (shopId, num, exceptId) => findDuplicateOrder(db, shopId, num, exceptId),
  });
  const fail = (errors: OrderFormErrors, duplicateOrderId?: number): SaveOrderResult => ({
    ok: false,
    errors,
    firstError: firstErrorField(values, errors),
    duplicateOrderId,
  });
  if (hasErrors(check.errors)) return fail(check.errors, check.duplicateOrderId);

  const shop = getShop(db, values.shopId as number);
  if (!shop) return fail({ shopId: t('orders:s11.errors.chooseShop') });
  const input = toOrderInput(values, shop);
  try {
    if (o.orderId === undefined) return { ok: true, orderId: createOrder(db, input).id };
    updateOrder(db, o.orderId, input);
    return { ok: true, orderId: o.orderId };
  } catch (e) {
    if (e instanceof RepoError && e.code === 'etsy_order_id_taken') {
      return fail({ etsyOrderId: t('orders:s11.errors.orderTaken', { number: input.etsyOrderId ?? '' }) }, e.detail);
    }
    if (e instanceof RepoError && e.code === 'order_needs_items') return fail({ items: t('orders:s11.errors.noItems') });
    throw e;
  }
}

// ---------------- listing picker ----------------

export interface ListingChoice {
  id: number;
  name: string;
  priceCents: number;
  defaultLabelCents: number;
  needsCost: boolean;
  archived: boolean;
}

/**
 * Listings the item picker offers for a shop: active ones by name, plus archived ones already on this order (an edit
 * must still show them). Search ignores case and extra spaces.
 */
export function listingChoices(db: AppDb, shopId: number, o: { query?: string; keepIds?: readonly number[] } = {}): ListingChoice[] {
  const list: Listing[] = listListings(db, { shopIds: [shopId] });
  for (const id of o.keepIds ?? []) {
    if (list.some((l) => l.id === id)) continue;
    const l = getListing(db, id);
    if (l && l.shopId === shopId) list.push(l);
  }
  const q = normalizeName(o.query ?? '');
  return list
    .filter((l) => q === '' || normalizeName(l.name).includes(q) || l.sku?.toLowerCase().includes(q))
    .map((l) => ({ id: l.id, name: l.name, priceCents: l.priceCents, defaultLabelCents: l.defaultLabelCents, needsCost: l.needsCost, archived: l.archivedAt !== null }));
}

/** Variation choices of a listing (hidden ones only when already chosen). Empty = no "Variation" field. */
export function variationChoices(db: AppDb, listingId: number, keepId?: number | null): Variation[] {
  const all = listVariations(db, listingId, { includeHidden: true });
  return all.filter((v) => !v.hidden || v.id === keepId);
}
