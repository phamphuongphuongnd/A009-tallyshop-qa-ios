/** S-11 Order editor: rules and messages (product.md §5 S-11), reducer, dirty flag, live summary (§3.3 / §8.3), save. */
import { getOrderFull } from '@/db/repos/orders';
import { archiveListing, listListings, listVariations } from '@/db/repos/listings';
import { updateShop } from '@/db/repos/shops';

import {
  emptyItem,
  fieldOrder,
  firstErrorField,
  formFromOrder,
  isOrderFormDirty,
  listingChoices,
  loadOrderForEdit,
  newOrderForm,
  offsiteDisabled,
  orderFormReducer,
  orderFormSummary,
  saveOrderForm,
  toOrderInput,
  validateOrderForm,
  variationChoices,
  type OrderFormAction,
  type OrderFormValues,
} from '..';
import { TODAY, sampleDb } from '../testing/sampleDb';

const run = (v: OrderFormValues, ...actions: OrderFormAction[]) => actions.reduce(orderFormReducer, v);

function setup() {
  const s = sampleDb();
  const listings = listListings(s.db, { shopIds: [s.ww] });
  const L = (prefix: string) => listings.find((l) => l.name.startsWith(prefix))!;
  return { ...s, L };
}

/** A filled new order for Willow & Wick: one item of `listing` at its price. */
function filled(s: ReturnType<typeof setup>, prefix = 'Cedar', extra: Partial<OrderFormValues> = {}): OrderFormValues {
  const v = newOrderForm({ today: TODAY, shopId: s.ww });
  const l = s.L(prefix);
  return { ...run(v, { type: 'chooseListing', key: v.items[0].key, listingId: l.id, priceCents: l.priceCents }), ...extra };
}

describe('S-11 rules and messages', () => {
  const s = setup();
  const check = (v: OrderFormValues, orderId?: number) =>
    validateOrderForm(v, { today: TODAY, orderId, findDuplicate: (shopId, n, except) => {
      const id = n === '3416' && shopId === s.ww ? s.orderId('3416') : undefined;
      return id !== except ? id : undefined;
    } });

  it('no item → "Add at least one item."', () => {
    const v = newOrderForm({ today: TODAY, shopId: s.ww });
    expect(check(v).errors).toEqual({ items: 'Add at least one item.' });
  });

  it('item discount over price × qty, and coupon over the items → "Discount can\'t be more than the item total."', () => {
    const v = filled(s);
    const k = v.items[0].key;
    expect(check(run(v, { type: 'setItem', key: k, field: 'itemDiscount', value: '34.01' })).errors).toEqual({
      [`items.${k}.itemDiscount`]: "Discount can't be more than the item total.",
    });
    expect(check(run(v, { type: 'setItem', key: k, field: 'itemDiscount', value: '34' })).errors).toEqual({});
    expect(check({ ...v, coupon: '34.01' }).errors).toEqual({ coupon: "Discount can't be more than the item total." });
    // Coupon counts the items after their own discounts.
    expect(check({ ...run(v, { type: 'setItem', key: k, field: 'itemDiscount', value: '4' }), coupon: '30.01' }).errors.coupon).toBeDefined();
    expect(check({ ...v, shipping: '4.99', shippingDiscount: '5' }).errors).toEqual({ shippingDiscount: "Shipping discount can't be more than shipping." });
  });

  it('same Etsy number in the shop → "Order #3416 is already in Tallyshop." + the id to open; own number on edit is fine', () => {
    const r = check(filled(s, 'Cedar', { etsyOrderId: '#3416' }));
    expect(r.errors.etsyOrderId).toBe('Order #3416 is already in Tallyshop.');
    expect(r.duplicateOrderId).toBe(s.orderId('3416'));
    expect(check(filled(s, 'Cedar', { etsyOrderId: '3416' }), s.orderId('3416')).errors).toEqual({});
    expect(check(filled(s, 'Cedar', { etsyOrderId: '34a16' })).errors.etsyOrderId).toBe('Use numbers only.');
    expect(check(filled(s, 'Cedar', { etsyOrderId: '' })).errors).toEqual({});
  });

  it('order date: required, real date, never in the future', () => {
    expect(check(filled(s, 'Cedar', { orderDate: '2026-12-03' })).errors).toEqual({ orderDate: "The order date can't be in the future." });
    expect(check(filled(s, 'Cedar', { orderDate: '' })).errors).toEqual({ orderDate: 'Enter the order date.' });
    expect(check(filled(s, 'Cedar', { orderDate: '2026-02-30' })).errors).toEqual({ orderDate: 'Enter the order date.' });
    expect(check(filled(s, 'Cedar', { orderDate: TODAY })).errors).toEqual({});
  });

  it('items: listing, qty 1–999, price; amounts must be amounts; note ≤ 500; shop required', () => {
    const v = filled(s);
    const k = v.items[0].key;
    expect(check(run(v, { type: 'setItem', key: k, field: 'qty', value: '0' })).errors).toEqual({ [`items.${k}.qty`]: 'Enter a quantity from 1 to 999.' });
    expect(check(run(v, { type: 'setItem', key: k, field: 'qty', value: '1000' })).errors[`items.${k}.qty`]).toBeDefined();
    expect(check(run(v, { type: 'setItem', key: k, field: 'qty', value: '999' })).errors).toEqual({});
    expect(check(run(v, { type: 'setItem', key: k, field: 'unitPrice', value: '' })).errors).toEqual({ [`items.${k}.unitPrice`]: 'Enter the unit price.' });
    expect(check({ ...v, giftWrap: 'abc', salesTax: '-2' }).errors).toEqual({ giftWrap: 'Enter an amount like 12.50.', salesTax: 'Enter an amount like 12.50.' });
    expect(check({ ...v, note: 'x'.repeat(501) }).errors).toEqual({ note: 'Keep the note to 500 characters or fewer.' });
    expect(check({ ...v, note: 'x'.repeat(500) }).errors).toEqual({});
    expect(check({ ...v, shopId: null }).errors.shopId).toBe('Choose a shop.');
    // A second row with only a price: "Choose a listing."; a blank extra row is ignored.
    const two = run(v, { type: 'addItem' });
    expect(check(two).errors).toEqual({});
    const k2 = two.items[1].key;
    expect(check(run(two, { type: 'setItem', key: k2, field: 'unitPrice', value: '5' })).errors).toEqual({ [`items.${k2}.listingId`]: 'Choose a listing.' });
  });

  it('first error in screen order (Save scrolls there)', () => {
    const v = { ...filled(s, 'Cedar', { orderDate: '2027-01-01', note: 'x'.repeat(600) }) };
    const errors = check(v).errors;
    expect(firstErrorField(v, errors)).toBe('orderDate');
    expect(fieldOrder(v).indexOf('note')).toBe(fieldOrder(v).length - 1);
  });
});

describe('S-11 reducer and dirty flag', () => {
  const s = setup();

  it('choosing a listing fills its price; another listing clears the variation; last row cannot be removed', () => {
    const v = newOrderForm({ today: TODAY, shopId: s.ww });
    const k = v.items[0].key;
    const custom = s.L('Custom');
    const large = listVariations(s.db, custom.id).find((x) => x.name === 'Large 16 oz')!;
    let w = run(v, { type: 'chooseListing', key: k, listingId: custom.id, priceCents: 5200 }, { type: 'chooseVariation', key: k, variationId: large.id });
    expect(w.items[0]).toMatchObject({ listingId: custom.id, variationId: large.id, unitPrice: '52.00', qty: '1' });
    w = run(w, { type: 'chooseListing', key: k, listingId: s.L('Cedar').id, priceCents: 3400 });
    expect(w.items[0]).toMatchObject({ variationId: null, unitPrice: '34.00' });
    expect(run(w, { type: 'removeItem', key: k }).items).toHaveLength(1);
    const two = run(w, { type: 'addItem' });
    expect(run(two, { type: 'removeItem', key: k }).items.map((i) => i.key)).toEqual([two.items[1].key]);
  });

  it('Offsite: disabled and off when the shop opted out', () => {
    const v = filled(s);
    expect(run(v, { type: 'setOffsite', value: true, optedOut: true }).offsite).toBe(false);
    expect(run(v, { type: 'setOffsite', value: true, optedOut: false }).offsite).toBe(true);
    const on = run(v, { type: 'setOffsite', value: true, optedOut: false });
    expect(run(on, { type: 'setShop', shopId: s.ww, optedOut: true }).offsite).toBe(false);
    expect(offsiteDisabled({ offsiteOptedOut: true })).toBe(true);
    expect(toOrderInput(on, { id: s.ww, offsiteOptedOut: true }).offsite).toBe(false);
  });

  it('"Which shop?": another shop clears the chosen listings (they belong to a shop)', () => {
    const v = filled(s);
    const w = run(v, { type: 'setShop', shopId: s.sb, optedOut: false });
    expect(w.shopId).toBe(s.sb);
    expect(w.items[0].listingId).toBeNull();
  });

  it('dirty only on a real change: opening an order and going back is not "Discard changes?"', () => {
    const data = loadOrderForEdit(s.db, s.orderId('3409'), TODAY)!;
    const v = data.values;
    expect(v).toMatchObject({ etsyOrderId: '3409', coupon: '3.40', shipping: '', labelCost: '', labelOnEtsy: true, note: '' });
    expect(isOrderFormDirty(v, v)).toBe(false);
    expect(isOrderFormDirty({ ...v, coupon: '3.4' }, v)).toBe(false);
    expect(isOrderFormDirty({ ...v, shipping: '0' }, v)).toBe(false);
    expect(isOrderFormDirty({ ...v, note: '  ' }, v)).toBe(false);
    expect(isOrderFormDirty({ ...v, coupon: '3.41' }, v)).toBe(true);
    expect(isOrderFormDirty({ ...v, labelCost: '0' }, v)).toBe(true); // $0 label ≠ default label
    expect(isOrderFormDirty(run(v, { type: 'addItem' }), v)).toBe(true);
    const fresh = newOrderForm({ today: TODAY, shopId: s.ww });
    expect(isOrderFormDirty({ ...fresh, items: [{ ...emptyItem() }] }, fresh)).toBe(false);
  });
});

describe('S-11 live summary (engine, §8.3)', () => {
  const s = setup();
  const model = s.model([s.ww]);

  it('3408 typed in by hand: Revenue 5200 · fees 338/192/20/780 · est. label 610 · cost 1200 · payout 3260', () => {
    const custom = s.L('Custom');
    const large = listVariations(s.db, custom.id).find((x) => x.name === 'Large 16 oz')!;
    const v0 = newOrderForm({ today: TODAY, shopId: s.ww });
    const k = v0.items[0].key;
    const v = run(
      v0,
      { type: 'set', field: 'orderDate', value: '2026-11-11' },
      { type: 'chooseListing', key: k, listingId: custom.id, priceCents: 5200 },
      { type: 'chooseVariation', key: k, variationId: large.id },
      { type: 'set', field: 'salesTax', value: '3.64' },
      { type: 'setOffsite', value: true, optedOut: false },
    );
    const sum = orderFormSummary(model, v, { today: TODAY })!;
    expect(sum).toMatchObject({
      revenueCents: 5200,
      transactionCents: 338,
      processingCents: 192,
      processingEstimated: true,
      renewalCents: 20,
      offsiteCents: 780,
      etsyFeesCents: 1330,
      labelCents: 610,
      labelEstimated: true,
      unitCostCents: 1200,
      profitBeforeAdsCents: 2060,
      estimatedPayoutCents: 3260,
      labelPlaceholder: 'est. $6.10',
    });
  });

  it('3406 with a label override: two items, profit 2136; rows still being typed count with what is valid', () => {
    const data = loadOrderForEdit(s.db, s.orderId('3406'), TODAY)!;
    expect(orderFormSummary(model, data.values, data.summary)).toMatchObject({ revenueCents: 4099, labelCents: 610, labelEstimated: false, profitBeforeAdsCents: 2136, labelPlaceholder: 'est. $4.80' });
    const half = run(data.values, { type: 'addItem' }, { type: 'setItem', key: -1, field: 'qty', value: '2' });
    expect(orderFormSummary(model, { ...half, giftWrap: 'oops' }, data.summary)!.revenueCents).toBe(4099);
    expect(orderFormSummary(model, { ...data.values, shopId: null }, data.summary)).toBeNull();
  });

  it('editing an order with a full refund: the refund follows the new Revenue (8806)', () => {
    const sbModel = s.model([s.sb]);
    const data = loadOrderForEdit(s.db, s.orderId('8806'), TODAY)!;
    expect(orderFormSummary(sbModel, data.values, data.summary)!.profitBeforeAdsCents).toBe(-1170);
    const k = data.values.items[0].key;
    const cheaper = run(data.values, { type: 'setItem', key: k, field: 'unitPrice', value: '40.00' });
    // Full refund of the whole new Revenue: still only renewal + label lost (restocked).
    expect(orderFormSummary(sbModel, cheaper, data.summary)!.profitBeforeAdsCents).toBe(-1170);
  });

  it('B-18: an amount error (item discount $999 > $34.00) → the summary is "invalid" (shows "—", not −$965)', () => {
    const data = loadOrderForEdit(s.db, s.orderId('3409'), TODAY)!;
    const k = data.values.items[0].key;
    const bad = run(data.values, { type: 'setItem', key: k, field: 'itemDiscount', value: '999' });
    const errors = validateOrderForm(bad, { today: TODAY, orderId: s.orderId('3409') }).errors;
    expect(errors[`items.${k}.itemDiscount`]).toBe("Discount can't be more than the item total.");
    expect(orderFormSummary(model, bad, data.summary, errors)!.invalid).toBe(true);
    expect(orderFormSummary(model, { ...data.values, coupon: '1..0' }, data.summary, { coupon: 'x' })!.invalid).toBe(true);
    // Other errors (no order number taken, a date) don't hide the numbers.
    expect(orderFormSummary(model, data.values, data.summary, { orderDate: 'x', shopId: 'y' })!.invalid).toBe(false);
    expect(orderFormSummary(model, data.values, data.summary)!.invalid).toBe(false);
  });

  it('imported order keeps the real processing fee "from Etsy" in the summary', () => {
    const data = loadOrderForEdit(s.db, s.orderId('3401'), TODAY)!;
    const sum = orderFormSummary(model, data.values, { ...data.summary, procFeeActualCents: 117 })!;
    expect([sum.processingCents, sum.processingEstimated]).toEqual([117, false]);
  });
});

describe('S-11 Save order', () => {
  it('new order → saved in one go, numbers as the summary said', () => {
    const s = setup();
    const v = filled(s, 'Lavender', { orderDate: '2026-11-30', etsyOrderId: '3430', shipping: '4.99', salesTax: '2.03', note: '  gift  ' });
    const r = saveOrderForm(s.db, v, { today: TODAY });
    if (!r.ok) throw new Error(JSON.stringify(r));
    const full = getOrderFull(s.db, r.orderId)!;
    expect(full.order).toMatchObject({ shopId: s.ww, etsyOrderId: '3430', orderDate: '2026-11-30', shippingCents: 499, salesTaxCents: 203, labelCents: null, labelOnEtsy: true, source: 'manual', editedByUser: false, note: 'gift' });
    expect(full.items).toEqual([expect.objectContaining({ listingId: s.L('Lavender').id, qty: 1, unitPriceCents: 2400, itemDiscountCents: 0 })]);
    expect(s.model([s.ww]).orderResultById.get(r.orderId)!.profitBeforeAds).toBe(1443);
  });

  it('errors come back with the first field; duplicate gives the order to open; nothing is written', () => {
    const s = setup();
    const bad = saveOrderForm(s.db, filled(s, 'Cedar', { etsyOrderId: '3416', orderDate: '2026-12-25' }), { today: TODAY });
    expect(bad).toMatchObject({
      ok: false,
      firstError: 'etsyOrderId',
      duplicateOrderId: s.orderId('3416'),
      errors: { etsyOrderId: 'Order #3416 is already in Tallyshop.', orderDate: "The order date can't be in the future." },
    });
    expect(saveOrderForm(s.db, newOrderForm({ today: TODAY, shopId: s.ww }), { today: TODAY })).toMatchObject({ ok: false, errors: { items: 'Add at least one item.' }, firstError: 'items' });
    expect(saveOrderForm(s.db, { ...filled(s), shopId: null }, { today: TODAY })).toMatchObject({ ok: false, firstError: 'shopId' });
  });

  it('the same number in another shop is fine (duplicate key = shop + number)', () => {
    const s = setup();
    const sbListing = listListings(s.db, { shopIds: [s.sb] })[0];
    const v0 = newOrderForm({ today: TODAY, shopId: s.sb });
    const v = run(v0, { type: 'chooseListing', key: v0.items[0].key, listingId: sbListing.id, priceCents: sbListing.priceCents }, { type: 'set', field: 'etsyOrderId', value: '3416' });
    expect(saveOrderForm(s.db, v, { today: TODAY }).ok).toBe(true);
  });

  it('edit → updated, marked "edited by you", full refund amount follows the new Revenue', () => {
    const s = setup();
    const id = s.orderId('8806');
    const data = loadOrderForEdit(s.db, id, TODAY)!;
    const k = data.values.items[0].key;
    const r = saveOrderForm(s.db, run(data.values, { type: 'setItem', key: k, field: 'unitPrice', value: '45' }, { type: 'set', field: 'labelCost', value: '11.00' }), { today: TODAY, orderId: id });
    expect(r).toEqual({ ok: true, orderId: id });
    const full = getOrderFull(s.db, id)!;
    expect(full.order).toMatchObject({ editedByUser: true, labelCents: 1100 });
    expect(full.items[0].unitPriceCents).toBe(4500);
    expect(full.refund).toMatchObject({ full: true, amountCents: 4500 });
  });

  it('Offsite saved off for an opted-out shop even if the values say on', () => {
    const s = setup();
    updateShop(s.db, s.ww, { offsiteOptedOut: true });
    const r = saveOrderForm(s.db, { ...filled(s), offsite: true }, { today: TODAY });
    if (!r.ok) throw new Error('save failed');
    expect(getOrderFull(s.db, r.orderId)!.order.offsite).toBe(false);
  });

  it('formFromOrder → toOrderInput round trip keeps every field', () => {
    const s = setup();
    const full = getOrderFull(s.db, s.orderId('3406'))!;
    const input = toOrderInput(formFromOrder(full), { id: s.ww, offsiteOptedOut: false });
    expect(input).toMatchObject({ etsyOrderId: '3406', orderDate: full.order.orderDate, labelCents: 610, shippingCents: 499, salesTaxCents: 287, couponCents: 0 });
    expect(input.items.map((i) => [i.listingId, i.qty, i.unitPriceCents])).toEqual(full.items.map((i) => [i.listingId, i.qty, i.unitPriceCents]));
  });
});

describe('S-11 listing picker', () => {
  it('active listings by name, search ignores case and spaces, archived kept when already on the order', () => {
    const s = setup();
    expect(listingChoices(s.db, s.ww).map((l) => l.name)).toEqual(['Cedar & Smoke Candle 12 oz', 'Custom Name Candle', 'Lavender Soy Candle 8 oz', 'Wax Melt Sampler']);
    expect(listingChoices(s.db, s.ww, { query: '  CANDLE   12 ' }).map((l) => l.name)).toEqual(['Cedar & Smoke Candle 12 oz']);
    const wax = s.L('Wax');
    archiveListing(s.db, wax.id, '2026-11-30');
    expect(listingChoices(s.db, s.ww).map((l) => l.name)).not.toContain('Wax Melt Sampler');
    expect(listingChoices(s.db, s.ww, { keepIds: [wax.id] }).find((l) => l.id === wax.id)).toMatchObject({ archived: true });
    expect(listingChoices(s.db, s.ww, { keepIds: [listListings(s.db, { shopIds: [s.sb] })[0].id] })).toHaveLength(3);
    const custom = s.L('Custom');
    expect(variationChoices(s.db, custom.id).map((v) => v.name)).toEqual(['Small 8 oz', 'Large 16 oz']);
  });
});
