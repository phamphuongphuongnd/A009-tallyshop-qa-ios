/**
 * S-12 Order detail (product.md §5): heading, shop, chips, source, items table, money table with "from Etsy" / "est."
 * and the actions Edit · Refund (or Edit refund / Remove refund) · Delete order (confirm, Undo).
 */
import { deleteOrder, getOrderFull, removeRefund, restoreOrder, setRefund, type OrderFull } from '@/db/repos/orders';
import type { AppDb } from '@/db/types';
import type { EngineModel, PayoutStatus } from '@/engine';
import { t } from '@/i18n';

import { formatDay, formatFullDate, formatUsd } from './format';
import { payoutStatusByOrder, type OrderChip } from './ordersList';

export type MoneyLineKey =
  | 'revenue'
  | 'salesTax'
  | 'transaction'
  | 'processing'
  | 'renewal'
  | 'offsite'
  | 'label'
  | 'unitCost'
  | 'refund'
  | 'feeCredits'
  | 'profitBeforeAds'
  | 'estimatedPayout';

export interface MoneyLine {
  key: MoneyLineKey;
  label: string;
  /** Signed as shown: refund negative, fee credits positive, costs as positive amounts (the screen writes them as costs). */
  cents: number;
  /** Small grey note: "not yours", "from Etsy", "est.", "needs a unit cost". */
  note?: string;
  /** Grey row (sales tax). */
  muted?: boolean;
  /** Bold total row. */
  total?: boolean;
}

export interface DetailItem {
  listingId: number;
  listingName: string;
  variationName: string | null;
  qty: number;
  unitPriceCents: number;
  itemDiscountCents: number;
  /** "1 × $52.00" */
  qtyPrice: string;
  /** "−$3.40 discount" or null */
  discount: string | null;
}

export interface OrderDetail {
  orderId: number;
  shopId: number;
  shopName: string;
  etsyOrderId: string | null;
  orderDate: string;
  /** "#3408 · Nov 11, 2026" */
  heading: string;
  /** "Imported from Etsy CSV Nov 30" / "Added by you" */
  source: string;
  chips: OrderChip[];
  payout: PayoutStatus | null;
  items: DetailItem[];
  money: MoneyLine[];
  hasRefund: boolean;
  /** Labels of the refund buttons: ["Refund"] or ["Edit refund", "Remove refund"]. */
  refundActions: ('refund' | 'editRefund' | 'removeRefund')[];
}

/** Everything S-12 shows, or undefined when the order no longer exists (deleted elsewhere → "This order was deleted."). */
export function getOrderDetail(db: AppDb, model: EngineModel, orderId: number): OrderDetail | undefined {
  const full = getOrderFull(db, orderId);
  const r = model.orderResultById.get(orderId);
  if (!full || !r) return undefined;
  const o = full.order;
  const date = formatFullDate(o.orderDate);
  const payout = payoutStatusByOrder(model, [o.shopId]).get(orderId)?.status ?? null;

  const chips: OrderChip[] = [];
  if (o.offsite) chips.push({ key: 'offsite', text: t('orders:s10.chips.offsite') });
  if (r.refundAmount > 0) chips.push({ key: 'refunded', text: t('orders:s10.chips.refunded', { amount: formatUsd(r.refundAmount) }) });
  if (payout) chips.push({ key: payout, text: t(`orders:s10.chips.${payout}`) });

  const imported = o.importedAt ? formatDay(o.importedAt.slice(0, 10)) : '';
  const source =
    o.source === 'csv'
      ? t(o.editedByUser ? 'orders:s12.sourceCsvEdited' : 'orders:s12.sourceCsv', { date: imported })
      : t('orders:s12.sourceManual');

  const items: DetailItem[] = full.items.map((it) => ({
    listingId: it.listingId,
    listingName: model.listingById.get(it.listingId)?.name ?? t('orders:s10.unknownListing'),
    variationName: it.variationId === null ? null : (model.variationById.get(it.variationId)?.name ?? null),
    qty: it.qty,
    unitPriceCents: it.unitPriceCents,
    itemDiscountCents: it.itemDiscountCents,
    qtyPrice: t('orders:s12.items.qtyPrice', { qty: it.qty, price: formatUsd(it.unitPriceCents) }),
    discount: it.itemDiscountCents > 0 ? t('orders:s12.items.discount', { amount: formatUsd(it.itemDiscountCents) }) : null,
  }));

  const est = t('orders:s12.money.est');
  const money: MoneyLine[] = [
    { key: 'revenue', label: t('orders:s12.money.revenue'), cents: r.revenue },
    { key: 'salesTax', label: t('orders:s12.money.salesTax'), cents: r.salesTax, note: t('orders:s12.money.notYours'), muted: true },
    { key: 'transaction', label: t('orders:s12.money.transaction'), cents: r.txnFee },
    {
      key: 'processing',
      label: t('orders:s12.money.processing'),
      cents: r.procFee,
      note: r.procFeeEstimated ? est : t('orders:s12.money.fromEtsy'),
    },
    { key: 'renewal', label: t('orders:s12.money.renewal'), cents: r.renewalFee },
  ];
  if (r.offsiteFee > 0 || o.offsite) money.push({ key: 'offsite', label: t('orders:s12.money.offsite'), cents: r.offsiteFee });
  money.push({ key: 'label', label: t('orders:s12.money.label'), cents: r.label, note: r.labelEstimated ? est : undefined });
  money.push({ key: 'unitCost', label: t('orders:s12.money.unitCost'), cents: r.unitCost, note: r.costMissing ? t('orders:s12.money.needsCost') : undefined });
  if (r.refunds.length > 0) {
    money.push({ key: 'refund', label: t('orders:s12.money.refund'), cents: -r.refundAmount });
    money.push({ key: 'feeCredits', label: t('orders:s12.money.feeCredits'), cents: r.credits });
  }
  money.push({ key: 'profitBeforeAds', label: t('orders:s12.money.profitBeforeAds'), cents: r.profitBeforeAds, total: true });
  money.push({ key: 'estimatedPayout', label: t('orders:s12.money.estimatedPayout'), cents: r.estimatedPayout });

  const hasRefund = full.refund !== null;
  return {
    orderId,
    shopId: o.shopId,
    shopName: model.shopById.get(o.shopId)?.name ?? '',
    etsyOrderId: o.etsyOrderId,
    orderDate: o.orderDate,
    heading: o.etsyOrderId ? t('orders:s12.heading', { number: o.etsyOrderId, date }) : t('orders:s12.headingNoNumber', { date }),
    source,
    chips,
    payout,
    items,
    money,
    hasRefund,
    refundActions: hasRefund ? ['editRefund', 'removeRefund'] : ['refund'],
  };
}

/** Confirm dialog title: "Delete order #3408?". */
export function deleteConfirmTitle(etsyOrderId: string | null): string {
  return etsyOrderId ? t('orders:s12.deleteTitle', { number: etsyOrderId }) : t('orders:s12.deleteTitleNoNumber');
}

export interface Undoable {
  /** Puts back exactly what was removed (same ids). Safe to call once; later calls do nothing. */
  undo: () => void;
}

/** S-12 "Delete order" → snackbar "Order deleted." [Undo] (5 s). */
export function deleteOrderWithUndo(db: AppDb, orderId: number): Undoable | undefined {
  const removed: OrderFull | undefined = deleteOrder(db, orderId);
  if (!removed) return undefined;
  let done = false;
  return {
    undo() {
      if (done) return;
      done = true;
      restoreOrder(db, removed);
    },
  };
}

/** S-12 "Remove refund" → snackbar "Refund removed." [Undo]. */
export function removeRefundWithUndo(db: AppDb, orderId: number): Undoable | undefined {
  const full = getOrderFull(db, orderId);
  const r = full?.refund;
  if (!r) return undefined;
  removeRefund(db, orderId);
  let done = false;
  return {
    undo() {
      if (done) return;
      done = true;
      setRefund(db, orderId, {
        refundDate: r.refundDate,
        full: r.full,
        amountCents: r.amountCents,
        restockable: r.restockable,
        returnLabelCents: r.returnLabelCents,
        returnLabelOnEtsy: r.returnLabelOnEtsy,
      });
    },
  };
}
