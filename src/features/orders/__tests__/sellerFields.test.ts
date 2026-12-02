/** PLAN "Quyết định khi ghép Phase 2 logic": CSV fields vs the seller's own fields (Offsite, label, label on Etsy, note). */
import { getOrderFull, updateOrder, type OrderInput } from '@/db/repos/orders';

import { formFromOrder, toOrderInput } from '..';
import { sampleDb } from '../testing/sampleDb';

function setup(num = '3401') {
  const s = sampleDb();
  const id = s.orderId(num);
  const input = (): OrderInput => toOrderInput(formFromOrder(getOrderFull(s.db, id)!), { id: s.ww, offsiteOptedOut: false });
  return { ...s, id, input };
}

describe('updateOrder: edited_by_user only for CSV fields', () => {
  it.each([
    ['Offsite', { offsite: true }],
    ['label', { labelCents: 999 }],
    ['label bought on Etsy', { labelOnEtsy: false }],
    ['note', { note: 'gift for mum' }],
  ] as const)('%s → saved, not "edited by you"', (_name, patch) => {
    const s = setup();
    updateOrder(s.db, s.id, { ...s.input(), ...patch });
    expect(getOrderFull(s.db, s.id)!.order).toMatchObject({ ...patch, editedByUser: false });
  });

  it.each([
    ['order date', { orderDate: '2026-11-03' }],
    ['Etsy number', { etsyOrderId: '3499' }],
    ['shipping', { shippingCents: 599 }],
    ['shipping discount', { shippingDiscountCents: 100 }],
    ['coupon', { couponCents: 100 }],
    ['gift wrap', { giftWrapCents: 300 }],
    ['sales tax', { salesTaxCents: 250 }],
  ] as const)('%s → "edited by you"', (_name, patch) => {
    const s = setup();
    updateOrder(s.db, s.id, { ...s.input(), ...patch });
    expect(getOrderFull(s.db, s.id)!.order).toMatchObject({ ...patch, editedByUser: true });
  });

  it('items (qty, price, discount, listing) → "edited by you"; same items re-saved → not', () => {
    const s = setup();
    updateOrder(s.db, s.id, s.input());
    expect(getOrderFull(s.db, s.id)!.order.editedByUser).toBe(false);
    const i = s.input();
    updateOrder(s.db, s.id, { ...i, items: [{ ...i.items[0], qty: 2 }] });
    expect(getOrderFull(s.db, s.id)!.order.editedByUser).toBe(true);
  });

  it('once edited, a later seller-only change keeps the flag', () => {
    const s = setup();
    updateOrder(s.db, s.id, { ...s.input(), salesTaxCents: 250 });
    updateOrder(s.db, s.id, { ...s.input(), offsite: true });
    expect(getOrderFull(s.db, s.id)!.order).toMatchObject({ offsite: true, editedByUser: true, salesTaxCents: 250 });
  });
});
