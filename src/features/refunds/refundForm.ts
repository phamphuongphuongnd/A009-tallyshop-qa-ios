/**
 * S-13 Refund sheet (product.md §5, §3.3): Full / Partial, amount ≤ Revenue, refund date, Restockable (Full only),
 * return label; live preview of the fee credits and of Profit before ads; save / remove through the repository.
 * A full refund is saved with `full: true` and amount = the order's current Revenue (PLAN "Quyết định khi ghép Phase 1").
 */
import { getOrderFull, setRefund } from '@/db/repos/orders';
import type { AppDb, Refund as DbRefund } from '@/db/types';
import { previewRefund, type EngineModel, type Refund } from '@/engine';
import { centsToInput, formatUsd, isIsoDay, parseMoneyInput } from '@/features/orders/format';
import { t } from '@/i18n';

export type RefundMode = 'full' | 'partial';

export interface RefundFormValues {
  mode: RefundMode;
  /** Partial only. */
  amount: string;
  refundDate: string;
  /** "Items came back and can be sold again" — Full only. */
  restockable: boolean;
  returnLabel: string;
  returnLabelOnEtsy: boolean;
}

export type RefundField = 'amount' | 'refundDate' | 'returnLabel';
export type RefundFormErrors = Partial<Record<RefundField, string>>;
export const REFUND_FIELDS: readonly RefundField[] = ['amount', 'refundDate', 'returnLabel'];

/** New refund: Full, today, return label bought on Etsy (like the order's label). */
export function newRefundForm(today: string): RefundFormValues {
  return { mode: 'full', amount: '', refundDate: today, restockable: false, returnLabel: '', returnLabelOnEtsy: true };
}

/** "Edit refund": the saved refund as form values. */
export function formFromRefund(r: Pick<DbRefund, 'full' | 'amountCents' | 'refundDate' | 'restockable' | 'returnLabelCents' | 'returnLabelOnEtsy'>): RefundFormValues {
  return {
    mode: r.full ? 'full' : 'partial',
    amount: r.full ? '' : centsToInput(r.amountCents),
    refundDate: r.refundDate,
    restockable: r.full && r.restockable,
    returnLabel: r.returnLabelCents === 0 ? '' : centsToInput(r.returnLabelCents),
    returnLabelOnEtsy: r.returnLabelOnEtsy,
  };
}

export type RefundFormAction =
  | { type: 'setMode'; mode: RefundMode }
  | { type: 'set'; field: 'amount' | 'refundDate' | 'returnLabel'; value: string }
  | { type: 'setRestockable'; value: boolean }
  | { type: 'setReturnLabelOnEtsy'; value: boolean }
  | { type: 'reset'; values: RefundFormValues };

export function refundFormReducer(v: RefundFormValues, a: RefundFormAction): RefundFormValues {
  switch (a.type) {
    case 'setMode':
      // Restockable only with a full refund.
      return { ...v, mode: a.mode, restockable: a.mode === 'full' ? v.restockable : false };
    case 'set':
      return { ...v, [a.field]: a.value };
    case 'setRestockable':
      return { ...v, restockable: v.mode === 'full' ? a.value : false };
    case 'setReturnLabelOnEtsy':
      return { ...v, returnLabelOnEtsy: a.value };
    case 'reset':
      return a.values;
  }
}

/** The Restockable switch is disabled on a partial refund. */
export const restockableDisabled = (v: RefundFormValues) => v.mode !== 'full';

function normalized(v: RefundFormValues) {
  const money = (s: string) => {
    const p = parseMoneyInput(s);
    return p.ok ? (p.cents ?? 0) : `?${s}`;
  };
  return [v.mode, v.mode === 'partial' ? money(v.amount) : 0, v.refundDate, v.mode === 'full' && v.restockable, money(v.returnLabel), v.returnLabelOnEtsy];
}

export function isRefundFormDirty(values: RefundFormValues, initial: RefundFormValues): boolean {
  return JSON.stringify(normalized(values)) !== JSON.stringify(normalized(initial));
}

export interface RefundContext {
  today: string;
  orderDate: string;
  /** Most that can be refunded: the order's Revenue (one refund per order). */
  maxCents: number;
}

/** S-13 rules: Partial amount > 0 and ≤ Revenue ("Can't refund more than $52.00."), date between order date and today. */
export function validateRefundForm(v: RefundFormValues, ctx: RefundContext): RefundFormErrors {
  const errors: RefundFormErrors = {};
  if (v.mode === 'partial') {
    const p = parseMoneyInput(v.amount);
    if (!p.ok) errors.amount = t('orders:s13.errors.amount');
    else if (p.cents === null || p.cents === 0) errors.amount = t('orders:s13.errors.amountRequired');
    else if (p.cents > ctx.maxCents) errors.amount = t('orders:s13.errors.tooMuch', { amount: formatUsd(ctx.maxCents) });
  }
  if (v.refundDate.trim() === '' || !isIsoDay(v.refundDate)) errors.refundDate = t('orders:s13.errors.dateRequired');
  else if (v.refundDate < ctx.orderDate) errors.refundDate = t('orders:s13.errors.beforeOrder');
  else if (v.refundDate > ctx.today) errors.refundDate = t('orders:s13.errors.dateFuture');
  if (!parseMoneyInput(v.returnLabel).ok) errors.returnLabel = t('orders:s13.errors.amount');
  return errors;
}

const cents = (s: string) => {
  const p = parseMoneyInput(s);
  return p.ok ? (p.cents ?? 0) : 0;
};

/** Valid values → repository input. Full refund = the whole Revenue. */
export function toRefundInput(v: RefundFormValues, revenueCents: number) {
  const full = v.mode === 'full';
  return {
    refundDate: v.refundDate,
    full,
    amountCents: full ? revenueCents : cents(v.amount),
    restockable: full && v.restockable,
    returnLabelCents: cents(v.returnLabel),
    returnLabelOnEtsy: v.returnLabelOnEtsy,
  };
}

export interface RefundPreviewText {
  txnCents: number;
  procCents: number;
  offsiteCents: number;
  creditsCents: number;
  profitBeforeCents: number;
  profitAfterCents: number;
  /** "Etsy credits back: transaction $0.65 · processing $0.37 · Offsite $1.50" */
  creditsLine: string;
  /** "Profit before ads changes: $20.60 → $13.12" */
  profitLine: string;
}

/**
 * Live preview through the engine (`previewRefund`). Partial amount still being typed counts when it is a valid amount
 * within Revenue; otherwise no preview (null). "Before" = the order as saved now (with its current refund, if any).
 */
export function refundPreview(model: EngineModel, orderId: number, v: RefundFormValues, existingRefundId?: number): RefundPreviewText | null {
  const r = model.orderResultById.get(orderId);
  if (!r) return null;
  const input = toRefundInput(v, r.revenue);
  if (v.mode === 'partial' && (!parseMoneyInput(v.amount).ok || input.amountCents <= 0 || input.amountCents > r.revenue)) return null;
  const draft: Refund = {
    id: existingRefundId ?? 'draft',
    orderId,
    refundDate: isIsoDay(v.refundDate) ? v.refundDate : r.order.orderDate,
    amountCents: input.amountCents,
    restockable: input.restockable,
    returnLabelCents: input.returnLabelCents,
    returnLabelOnEtsy: input.returnLabelOnEtsy,
  };
  const p = previewRefund(model, orderId, draft);
  if (!p) return null;
  const parts = [t('orders:s13.creditTransaction', { amount: formatUsd(p.txnCredit) }), t('orders:s13.creditProcessing', { amount: formatUsd(p.procCredit) })];
  if (r.offsiteFee > 0) parts.push(t('orders:s13.creditOffsite', { amount: formatUsd(p.offsiteCredit) }));
  return {
    txnCents: p.txnCredit,
    procCents: p.procCredit,
    offsiteCents: p.offsiteCredit,
    creditsCents: p.credits,
    profitBeforeCents: p.profitBeforeAdsBefore,
    profitAfterCents: p.profitBeforeAdsAfter,
    creditsLine: t('orders:s13.creditsBack', { parts: parts.join(' · ') }),
    profitLine: t('orders:s13.profitChanges', { before: formatUsd(p.profitBeforeAdsBefore), after: formatUsd(p.profitBeforeAdsAfter) }),
  };
}

export interface RefundSheetData {
  orderId: number;
  /** "Refund #3408" */
  etsyOrderId: string | null;
  orderDate: string;
  revenueCents: number;
  values: RefundFormValues;
  /** Saved refund (S-12 "Edit refund"), else undefined. */
  existingRefundId?: number;
}

/** Opens S-13 for an order: the saved refund, or a new one. Revenue from the engine (the number the screen shows). */
export function loadRefundSheet(db: AppDb, model: EngineModel, orderId: number, today: string): RefundSheetData | undefined {
  const full = getOrderFull(db, orderId);
  const r = model.orderResultById.get(orderId);
  if (!full || !r) return undefined;
  return {
    orderId,
    etsyOrderId: full.order.etsyOrderId,
    orderDate: full.order.orderDate,
    revenueCents: r.revenue,
    values: full.refund ? formFromRefund(full.refund) : newRefundForm(today),
    existingRefundId: full.refund?.id,
  };
}

export type SaveRefundResult = { ok: true } | { ok: false; errors: RefundFormErrors; firstError?: RefundField };

/** "Save refund" (replaces the order's refund, one per order). */
export function saveRefundForm(db: AppDb, sheet: Pick<RefundSheetData, 'orderId' | 'orderDate' | 'revenueCents'>, v: RefundFormValues, today: string): SaveRefundResult {
  const errors = validateRefundForm(v, { today, orderDate: sheet.orderDate, maxCents: sheet.revenueCents });
  if (Object.keys(errors).length > 0) return { ok: false, errors, firstError: REFUND_FIELDS.find((f) => errors[f] !== undefined) };
  setRefund(db, sheet.orderId, toRefundInput(v, sheet.revenueCents));
  return { ok: true };
}
