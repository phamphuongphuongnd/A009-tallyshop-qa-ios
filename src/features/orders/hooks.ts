/**
 * React side of S-10 … S-12 (the screens come later, Phase 2 (b)). Shop + period and the engine model come from the
 * shared state (`@/state`, 2C); the pure functions still take shop ids / period as parameters. Every DB read is a
 * `useLive` query or the shared model, so a write anywhere refreshes the numbers.
 */
import { useCallback, useReducer, useState } from 'react';

import { db } from '@/db/client';
import { getShop } from '@/db/repos/shops';
import { useLive } from '@/db/useLive';
import { t } from '@/i18n';
import { memoForModel, useEngineModel, useShopAndPeriod } from '@/state';

import { deleteOrderWithUndo, getOrderDetail, removeRefundWithUndo } from './orderDetail';
import {
  cleanOrderNumber,
  hasErrors,
  isOrderFormDirty,
  newOrderForm,
  offsiteDisabled,
  orderFormReducer,
  orderFormSummary,
  validateOrderForm,
  type OrderFieldKey,
  type OrderFormErrors,
  type OrderFormValues,
  type SummaryContext,
} from './orderForm';
import { emptyText, orderChips, orderResultsNewestFirst, ordersPage, payoutStatusByOrder, type OrderFilter } from './ordersList';
import { findDuplicateOrder, listingChoices, loadOrderForEdit, saveOrderForm, variationChoices } from './orderSave';

/** S-10 shows this many orders, then this many more each time the list reaches its end. */
export const ORDERS_PAGE = 40;

/**
 * S-10: the shop(s) and period on screen, search box, filter chips and the grouped rows. `periodLabel` = the header's
 * period text ("Nov 2026") for the empty state "No orders in Nov 2026".
 */
export function useOrdersList(o: { periodLabel: string; initialFilter?: OrderFilter; listingId?: number | null }) {
  'use no memo';
  const [filter, setFilter] = useState<OrderFilter>(o.initialFilter ?? 'all');
  const [query, setQuery] = useState('');
  const { model, shopIds, sp } = useEngineModel('selected');
  // r7: what costs on 20,000 orders is kept per model — the newest-first results of the period and the FIFO payout
  // status of the shops; typing, a chip or the next page only filters them and builds rows for the page on screen.
  const ids = shopIds.join(',');
  const results = memoForModel(model, ['s10', ids, sp.period.from, sp.period.to].join('|'), () => orderResultsNewestFirst(model, shopIds, sp.period));
  const payouts = memoForModel(model, `s10payouts|${ids}`, () => payoutStatusByOrder(model, shopIds));
  // Pages of ORDERS_PAGE rows: the list asks for the next one at its end; another view starts again at the first.
  const viewKey = [ids, sp.period.from, sp.period.to, filter, query, o.listingId ?? ''].join('|');
  const [limit, setLimit] = useState({ key: viewKey, n: ORDERS_PAGE });
  if (limit.key !== viewKey) setLimit({ key: viewKey, n: ORDERS_PAGE });
  const n = limit.key === viewKey ? limit.n : ORDERS_PAGE;
  const view = memoForModel(model, `s10page|${viewKey}|${n}`, () => ordersPage(model, { filter, query, listingId: o.listingId, limit: n }, results, payouts));
  const hasMore = view.hasMore;
  const loadMore = useCallback(() => setLimit((l) => (l.key === viewKey ? { key: l.key, n: l.n + ORDERS_PAGE } : l)), [viewKey]);
  return {
    filter,
    setFilter,
    query,
    setQuery,
    ...view,
    /** The list's end was reached: show the next page (no-op when all are shown). */
    loadMore: hasMore ? loadMore : undefined,
    chipsOf: orderChips,
    /** Shown when `rows` is empty. */
    empty: view.rows.length === 0 ? emptyText({ periodLabel: o.periodLabel, filter, query, totalInPeriod: view.totalInPeriod }) : null,
    /** Shop name on rows at All shops. */
    showShop: sp.isAll,
    /** "Add order" / "Import CSV" at All shops ask "Which shop?" first (null = ask). */
    addShopId: sp.isAll ? null : (sp.shop?.id ?? null),
    /** Name for the "orders of one listing" chip (S-07 "See all"); null without that filter. */
    listingName: o.listingId ? (model.listingById.get(o.listingId)?.name ?? t('orders:s10.unknownListing')) : null,
  };
}

function sameErrors(a: OrderFormErrors, b: OrderFormErrors): boolean {
  const ka = Object.keys(a) as OrderFieldKey[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

/** S-12: detail + actions. `detail` undefined = the order is gone ("This order was deleted."). */
export function useOrderDetail(orderId: number) {
  'use no memo';
  // Every shop: the order may belong to any shop, whatever is selected (shared with S-03's totals).
  const { model } = useEngineModel('all');
  const detail = useLive(() => getOrderDetail(db, model, orderId), [model, orderId], ['orders', 'order_items', 'refunds']);
  return {
    detail,
    /** "Delete order" after the confirm → { undo } for the 5 s snackbar. */
    deleteOrder: () => deleteOrderWithUndo(db, orderId),
    /** "Remove refund" → { undo }. */
    removeRefund: () => removeRefundWithUndo(db, orderId),
  };
}

function initialForm(o: { orderId?: number; shopId: number | null; today: string }): { values: OrderFormValues; summary: SummaryContext; missing: boolean } {
  const { today } = o;
  if (o.orderId === undefined) return { values: newOrderForm({ today, shopId: o.shopId }), summary: { today }, missing: false };
  const data = loadOrderForEdit(db, o.orderId, today);
  if (!data) return { values: newOrderForm({ today, shopId: o.shopId }), summary: { today }, missing: true };
  return { ...data, missing: false };
}

/**
 * S-11 form: values + reducer, errors of touched fields (all after Save), live summary, dirty flag for
 * "Discard changes?", listing / variation choices, and Save. A new order starts in the shop on screen; at All shops
 * the shop is null until "Which shop?" (`dispatch({ type: 'setShop', … })`), unless `shopId` is given.
 */
export function useOrderForm(o: { orderId?: number; shopId?: number | null } = {}) {
  'use no memo';
  const sp = useShopAndPeriod();
  const today = sp.today;
  const [init] = useState(() => initialForm({ orderId: o.orderId, shopId: o.shopId !== undefined ? o.shopId : sp.isAll ? null : (sp.shop?.id ?? null), today }));
  const [values, dispatch] = useReducer(orderFormReducer, init.values);
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [saveErrors, setSaveErrors] = useState<OrderFormErrors>({});
  const [duplicateOrderId, setDuplicateOrderId] = useState<number | undefined>();

  const shop = useLive(() => (values.shopId === null ? undefined : getShop(db, values.shopId)), [values.shopId], ['shops']);
  const { model } = useEngineModel('all');

  // Perf (typing in S-11): the DB is asked again only when the shop, order number or items change — not per keystroke.
  const number = cleanOrderNumber(values.etsyOrderId);
  const duplicateOf = useLive(
    () => (values.shopId !== null && /^\d+$/.test(number) ? findDuplicateOrder(db, values.shopId, number, o.orderId) : undefined),
    [values.shopId, number, o.orderId],
    ['orders'],
  );
  const keepIds = values.items.map((i) => i.listingId).filter((x): x is number => x !== null);
  const allChoices = useLive(
    () => (values.shopId === null ? [] : listingChoices(db, values.shopId, { keepIds })),
    [values.shopId, keepIds.join(',')],
    ['listings'],
  );

  const check = validateOrderForm(values, {
    today,
    orderId: o.orderId,
    findDuplicate: (shopId, num, exceptId) =>
      shopId === values.shopId && num === number && exceptId === o.orderId ? duplicateOf : findDuplicateOrder(db, shopId, num, exceptId),
  });
  const all = { ...check.errors, ...saveErrors };
  const fresh: OrderFormErrors = submitted ? all : Object.fromEntries(Object.entries(all).filter(([k]) => touched.has(k)));
  // Same object while the messages are the same: fields that only read `errors` don't re-render on every keystroke.
  // (State adjusted during render — React re-renders at once, before anything is drawn.)
  const [errors, setErrors] = useState(fresh);
  if (!sameErrors(errors, fresh)) setErrors(fresh);

  // A change clears the error a failed save left (the rules above re-check every render). Stable: the form's fields
  // keep the same handlers from one keystroke to the next.
  const update = useCallback<typeof dispatch>((a) => {
    setSaveErrors((e) => (Object.keys(e).length === 0 ? e : {}));
    dispatch(a);
  }, []);
  const blur = useCallback((field: OrderFieldKey) => setTouched((s) => (s.has(field) ? s : new Set(s).add(field))), []);

  return {
    values,
    dispatch: update,
    errors,
    /** [Open it] next to "Order #3416 is already in Tallyshop." */
    duplicateOrderId: check.duplicateOrderId ?? duplicateOrderId,
    /** The order to edit no longer exists. */
    missing: init.missing,
    shop,
    /** "Shop" field only at All shops (§5 S-11). */
    showShopField: sp.isAll,
    shopChoices: sp.activeShops,
    offsiteDisabled: offsiteDisabled(shop),
    summary: orderFormSummary(model, values, init.summary, check.errors),
    dirty: isOrderFormDirty(values, init.values),
    /** Leaving a field shows its error (§5.0 "Kiểm lỗi khi rời ô và khi Save"). */
    blur,
    /** The shop's listings for the item cards (cached); `listings(query)` asks the DB for the picker's search. */
    listingChoices: allChoices,
    listings: (query?: string) => (!query ? allChoices : values.shopId === null ? [] : listingChoices(db, values.shopId, { query, keepIds })),
    variations: (listingId: number, keepId?: number | null) => variationChoices(db, listingId, keepId),
    /** "Save order" → { ok, orderId } or the errors + first field to scroll to. */
    save: () => {
      setSubmitted(true);
      const r = saveOrderForm(db, values, { today, orderId: o.orderId });
      if (!r.ok) {
        setSaveErrors(hasErrors(check.errors) ? {} : r.errors);
        setDuplicateOrderId(r.duplicateOrderId);
      }
      return r;
    },
  };
}
