/**
 * S-17 Payouts view-model (product.md §3.7, §5 S-17). Pure: engine model in, display rows out — the screen only lays
 * them out. One shop → hero + "+ / −" table + Orders not paid out yet (oldest first) + Deposits (newest first);
 * All shops → one Held row per shop + total. Amounts stay in cents next to their display text.
 */
import { payoutsForShop, type EngineModel, type Id, type IsoDate, type OrderPayoutStatus, type PayoutStatus, type PayoutsResult } from '@/engine';
import { t } from '@/i18n';
import { formatLongDate, formatMoney, formatShortDate, formatSignedMoney } from '@/pdf/format';

export type PayoutLineKey = 'opening' | 'estimatedPayouts' | 'etsyAds' | 'overheads' | 'refunds' | 'deposits' | 'held';

export interface PayoutLine {
  key: PayoutLineKey;
  label: string;
  /** Signed as shown: credits +, charges and deposits −. */
  cents: number;
  text: string;
  /** "Held by Etsy" closing row (bold). */
  total: boolean;
}

export interface NotPaidOutRow {
  orderId: Id;
  /** "#3415 · Nov 24" */
  title: string;
  status: Exclude<PayoutStatus, 'paidOut'>;
  /** "Partly paid out" / "Held" */
  statusLabel: string;
  /** Still held (the big number): partly → what is left, held → the whole payout. */
  leftCents: number;
  leftText: string;
  payoutCents: number;
  /** Partly only: "of $20.93 left". */
  ofText: string | null;
  refunded: boolean;
}

export interface DepositRow {
  id: Id;
  date: IsoDate;
  /** "Nov 24" */
  dateLabel: string;
  amountCents: number;
  amountText: string;
  /** "Imported", the note, "Before Dec 2 — not counted" (Track payouts from), joined by " · "; '' when nothing to say. */
  subtitle: string;
  source: 'manual' | 'csv';
  note: string | null;
  /** Dated before "Track payouts from": listed, but not in Held. */
  counted: boolean;
}

export interface ShopPayoutsView {
  kind: 'shop';
  shopId: Id;
  heldCents: number;
  heldText: string;
  heldNegative: boolean;
  /** "Estimated payouts − Etsy charges − deposits since Nov 1, 2026" */
  explanation: string;
  lines: PayoutLine[];
  /** The first `limit` orders not paid out (oldest first) — B-11: never thousands of rows at once. */
  notPaidOut: NotPaidOutRow[];
  /** All orders not paid out (Partly + Held). */
  notPaidOutCount: number;
  /** The newest `limit` deposits. */
  deposits: DepositRow[];
  depositsCount: number;
  /** Yellow card when Held < 0 (§3.7). */
  negativeCard: string | null;
  /** Fixed payment-reserve note (§3.7). */
  reserveNote: string;
  /** No tracked order yet: "No orders to track yet" + "Payouts start from {date}." [Change start date]. */
  empty: { title: string; body: string; action: string } | null;
  result: PayoutsResult;
}

export interface ShopHeldRow {
  shopId: Id;
  name: string;
  heldCents: number;
  heldText: string;
  heldNegative: boolean;
  partlyCount: number;
  heldCount: number;
  /** "1 partly paid · 1 held" / "All paid out" / "No orders yet" */
  detail: string;
}

export interface AllShopsPayoutsView {
  kind: 'all';
  heldCents: number;
  heldText: string;
  heldNegative: boolean;
  rows: ShopHeldRow[];
  totalLabel: string;
  negativeCard: string | null;
  reserveNote: string;
  empty: { title: string; body: string; action: string } | null;
}

export type PayoutsView = ShopPayoutsView | AllShopsPayoutsView;

/** Rows built per list on first open; "Show more" adds PAGE_MORE (B-11). */
export const PAGE_FIRST = 20;
export const PAGE_MORE = 50;

export interface PayoutsViewOptions {
  /** Rows of "Orders not paid out yet" to build (default PAGE_FIRST). */
  ordersLimit?: number;
  /** Rows of "Deposits" to build (default PAGE_FIRST). */
  depositsLimit?: number;
  /** Count only what is dated up to this day (the hook passes today; tests pass the end of the sample month). */
  asOf?: IsoDate;
  /** For "Nov 24" vs "Nov 24, 2025". Defaults to `asOf`. */
  today?: IsoDate;
}

const reserveNote = () => t('payouts:s17.reserveNote');
const negativeCard = (neg: boolean) => (neg ? t('payouts:s17.negativeCard') : null);

function emptyState(trackFrom: IsoDate | null) {
  return {
    title: t('payouts:s17.empty.title'),
    // A shop always has "Track payouts from" in the DB; the engine allows null (= every order).
    body: trackFrom ? t('payouts:s17.empty.body', { date: formatLongDate(trackFrom) }) : '',
    action: t('payouts:s17.empty.action'),
  };
}

function orderTitle(o: OrderPayoutStatus, today?: IsoDate): string {
  const date = formatShortDate(o.orderDate, today);
  return o.etsyOrderId ? t('payouts:s17.orderTitle', { number: o.etsyOrderId, date }) : `${t('payouts:s17.manualOrder')} · ${date}`;
}

function notPaidOutRow(o: OrderPayoutStatus, today?: IsoDate): NotPaidOutRow {
  const status = o.status === 'partly' ? 'partly' : 'held';
  return {
    orderId: o.orderId,
    title: orderTitle(o, today),
    status,
    statusLabel: t(`payouts:s17.status.${status}`),
    leftCents: o.leftCents,
    leftText: formatMoney(o.leftCents),
    payoutCents: o.payoutCents,
    ofText: status === 'partly' ? t('payouts:s17.leftOf', { total: formatMoney(o.payoutCents) }) : null,
    refunded: o.refunded,
  };
}

function depositRows(model: EngineModel, r: PayoutsResult, limit: number, today?: IsoDate): { rows: DepositRow[]; count: number } {
  const list = [...(model.depositsByShop.get(r.shopId) ?? [])].sort((a, b) =>
    a.depositDate !== b.depositDate ? (a.depositDate < b.depositDate ? 1 : -1) : Number(b.id) - Number(a.id),
  );
  const rows = list.slice(0, limit).map((d): DepositRow => {
    const source = d.source === 'csv' ? 'csv' : 'manual';
    const note = d.note?.trim() ? d.note.trim() : null;
    const counted = r.trackFrom === null || d.depositDate >= r.trackFrom;
    // B-09: the cut-off is "Track payouts from", not the deposit's own date.
    const before = counted || !r.trackFrom ? null : t('payouts:s17.beforeTrackFrom', { date: formatShortDate(r.trackFrom, today) });
    const subtitle = [source === 'csv' ? t('payouts:s17.imported') : null, note, before].filter(Boolean).join(' · ');
    return {
      id: d.id,
      date: d.depositDate,
      dateLabel: formatShortDate(d.depositDate, today),
      amountCents: d.amountCents,
      amountText: formatMoney(d.amountCents),
      subtitle,
      source,
      note,
      counted,
    };
  });
  return { rows, count: list.length };
}

function line(key: PayoutLineKey, signed: number, total = false): PayoutLine {
  const cents = signed || 0; // never −0 (a charge of $0 negated)
  return {
    key,
    label: t(`payouts:s17.lines.${key}`),
    cents,
    text: key === 'opening' || total ? formatMoney(cents) : formatSignedMoney(cents),
    total,
  };
}

export function shopPayoutsView(model: EngineModel, shopId: Id, opts: PayoutsViewOptions = {}): ShopPayoutsView {
  const today = opts.today ?? opts.asOf;
  const r = payoutsForShop(model, shopId, opts.asOf);
  const deposits = depositRows(model, r, opts.depositsLimit ?? PAGE_FIRST, today);
  return {
    kind: 'shop',
    shopId,
    heldCents: r.heldByEtsyCents,
    heldText: formatMoney(r.heldByEtsyCents),
    heldNegative: r.heldNegative,
    explanation: r.trackFrom ? t('payouts:s17.explanation', { date: formatLongDate(r.trackFrom) }) : t('payouts:s17.explanationAllTime'),
    lines: [
      line('opening', r.openingBalanceCents),
      line('estimatedPayouts', r.estimatedPayoutsCents),
      line('etsyAds', -r.adChargesCents),
      line('overheads', -r.overheadChargesCents),
      line('refunds', -r.refundDebitsCents),
      line('deposits', -r.depositsCents),
      line('held', r.heldByEtsyCents, true),
    ],
    notPaidOut: r.notPaidOut.slice(0, opts.ordersLimit ?? PAGE_FIRST).map((o) => notPaidOutRow(o, today)),
    notPaidOutCount: r.notPaidOut.length,
    deposits: deposits.rows,
    depositsCount: deposits.count,
    negativeCard: negativeCard(r.heldNegative),
    reserveNote: reserveNote(),
    empty: r.orders.length === 0 ? emptyState(r.trackFrom) : null,
    result: r,
  };
}

function shopRowDetail(r: PayoutsResult, partly: number, held: number): string {
  if (r.orders.length === 0) return t('payouts:s17.shopRow.noOrders');
  const bits: string[] = [];
  if (partly > 0) bits.push(t('payouts:s17.shopRow.partly', { count: partly }));
  if (held > 0) bits.push(t('payouts:s17.shopRow.held', { count: held }));
  return bits.length ? bits.join(' · ') : t('payouts:s17.shopRow.allPaid');
}

export function allShopsPayoutsView(model: EngineModel, shopIds: readonly Id[], opts: PayoutsViewOptions = {}): AllShopsPayoutsView {
  const results = shopIds.map((id) => payoutsForShop(model, id, opts.asOf));
  const rows = results.map((r): ShopHeldRow => {
    const partly = r.notPaidOut.filter((o) => o.status === 'partly').length;
    const held = r.notPaidOut.filter((o) => o.status === 'held').length;
    return {
      shopId: r.shopId,
      name: model.shopById.get(r.shopId)?.name ?? '',
      heldCents: r.heldByEtsyCents,
      heldText: formatMoney(r.heldByEtsyCents),
      heldNegative: r.heldNegative,
      partlyCount: partly,
      heldCount: held,
      detail: shopRowDetail(r, partly, held),
    };
  });
  const total = rows.reduce((s, r) => s + r.heldCents, 0);
  const noOrders = results.every((r) => r.orders.length === 0);
  // Earliest start date across the shops for the empty state.
  const starts = results.map((r) => r.trackFrom).filter((d): d is IsoDate => d !== null).sort();
  return {
    kind: 'all',
    heldCents: total,
    heldText: formatMoney(total),
    heldNegative: total < 0,
    rows,
    totalLabel: t('payouts:s17.totalHeld'),
    negativeCard: negativeCard(rows.some((r) => r.heldNegative)),
    reserveNote: reserveNote(),
    empty: noOrders ? emptyState(starts[0] ?? null) : null,
  };
}

/** One shop id → the shop view; several (All shops) → one row per shop + total. */
export function payoutsView(model: EngineModel, shopIds: readonly Id[], opts: PayoutsViewOptions = {}): PayoutsView {
  return shopIds.length === 1 ? shopPayoutsView(model, shopIds[0], opts) : allShopsPayoutsView(model, shopIds, opts);
}
