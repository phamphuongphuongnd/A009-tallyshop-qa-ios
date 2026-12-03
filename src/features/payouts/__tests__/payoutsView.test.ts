/** S-17 view-model on the §8 sample (product.md §8.5, §5 S-17). */
import { createDeposit } from '@/db/repos/entries';

import { emptyShop, sampleDb } from '../__fixtures__/sample';
import { loadModel } from '../loadModel';
import { allShopsPayoutsView, payoutsView, shopPayoutsView, type ShopPayoutsView } from '../payoutsView';

const NOV_END = '2026-11-30';

describe('S-17 one shop — Willow & Wick (§8.5)', () => {
  const { ww, model } = sampleDb();
  const v = shopPayoutsView(model([ww]), ww, { asOf: NOV_END, today: '2026-12-02' });

  it('hero: Held by Etsy $31.13, since Nov 1, 2026', () => {
    expect(v.heldCents).toBe(3113);
    expect(v.heldText).toBe('$31.13');
    expect(v.heldNegative).toBe(false);
    expect(v.explanation).toBe('Estimated payouts − Etsy charges − deposits since Nov 1, 2026');
  });

  it('the + / − table matches §8.5 to the cent', () => {
    expect(v.lines.map((l) => [l.key, l.cents, l.text])).toEqual([
      ['opening', 0, '$0.00'],
      ['estimatedPayouts', 40061, '+$400.61'],
      ['etsyAds', -14200, '−$142.00'],
      ['overheads', -1000, '−$10.00'],
      ['refunds', -748, '−$7.48'],
      ['deposits', -21000, '−$210.00'],
      ['held', 3113, '$31.13'],
    ]);
    expect(v.lines.map((l) => l.label)).toEqual([
      'Opening balance',
      'Estimated payouts',
      'Etsy Ads',
      'Etsy charges (overheads)',
      'Refunds',
      'Deposits',
      'Held by Etsy',
    ]);
    // The table adds up.
    expect(v.lines.slice(0, -1).reduce((s, l) => s + l.cents, 0)).toBe(v.heldCents);
  });

  it('orders not paid out yet, oldest first: #3415 partly ($8.28 of $20.93 left), #3416 held', () => {
    expect(v.notPaidOut.map((o) => [o.title, o.status, o.statusLabel, o.leftText, o.ofText])).toEqual([
      ['#3415 · Nov 24', 'partly', 'Partly paid out', '$8.28', 'of $20.93 left'],
      ['#3416 · Nov 26', 'held', 'Held', '$22.85', null],
    ]);
    // FIFO: 3401…3414 paid out.
    expect(v.result.orders.filter((o) => o.status === 'paidOut')).toHaveLength(14);
    expect(v.result.orders.find((o) => o.etsyOrderId === '3415')?.paidCents).toBe(1265);
  });

  it('deposits newest first', () => {
    expect(v.deposits.map((d) => [d.dateLabel, d.amountText, d.counted])).toEqual([
      ['Nov 24', '$120.00', true],
      ['Nov 10', '$90.00', true],
    ]);
  });

  it('reserve note always; no yellow card; not empty', () => {
    expect(v.reserveNote).toContain('payment reserve');
    expect(v.reserveNote).toContain('Shop Manager → Finances → Payment account');
    expect(v.negativeCard).toBeNull();
    expect(v.empty).toBeNull();
  });
});

describe('S-17 Second Bloom Vintage (§8.5)', () => {
  const { sb, model } = sampleDb();
  const v = payoutsView(model([sb]), [sb], { asOf: NOV_END }) as ShopPayoutsView;

  it('Held $73.74: credits 19683 − refund debit 4309 − deposits 8000', () => {
    expect(v.kind).toBe('shop');
    expect(v.heldCents).toBe(7374);
    expect(v.lines.map((l) => l.cents)).toEqual([0, 19683, 0, 0, -4309, -8000, 7374]);
    expect(v.lines[2].text).toBe('$0.00');
  });

  it('#8805 partly (329 of 4564 paid), #8806 held and refunded', () => {
    expect(v.notPaidOut.map((o) => [o.title, o.status, o.leftCents, o.payoutCents, o.refunded])).toEqual([
      ['#8805 · Nov 19', 'partly', 4564 - 329, 4564, false],
      ['#8806 · Nov 25', 'held', 3139, 3139, true],
    ]);
  });
});

describe('S-17 All shops', () => {
  const { ww, sb, model } = sampleDb();
  const v = allShopsPayoutsView(model(), [ww, sb], { asOf: NOV_END });

  it('one row per shop + total $104.87 (§8.5)', () => {
    expect(v.heldCents).toBe(10487);
    expect(v.heldText).toBe('$104.87');
    expect(v.totalLabel).toBe('Total held');
    expect(v.rows.map((r) => [r.name, r.heldText, r.detail])).toEqual([
      ['Willow & Wick', '$31.13', '1 partly paid · 1 held'],
      ['Second Bloom Vintage', '$73.74', '1 partly paid · 1 held'],
    ]);
    expect(v.negativeCard).toBeNull();
    expect(v.empty).toBeNull();
  });

  it('payoutsView picks the All shops view for several ids', () => {
    expect(payoutsView(model(), [ww, sb], { asOf: NOV_END }).kind).toBe('all');
  });
});

describe('S-17 states', () => {
  it('Held < 0 → yellow card (shop and All shops)', () => {
    const { db, ww, sb, model } = sampleDb();
    createDeposit(db, { shopId: ww, depositDate: '2026-11-28', amountCents: 5000, source: 'manual' });
    const v = shopPayoutsView(model([ww]), ww, { asOf: NOV_END });
    expect(v.heldCents).toBe(3113 - 5000);
    expect(v.heldText).toBe('−$18.87');
    expect(v.heldNegative).toBe(true);
    expect(v.negativeCard).toBe(
      "Etsy may have taken more than this app knows about (ads, labels, fees). If your balance can't cover fees, Etsy charges your card.",
    );
    // Every order is settled once charges + deposits pass all payouts.
    expect(v.notPaidOut).toEqual([]);
    const all = allShopsPayoutsView(model(), [ww, sb], { asOf: NOV_END });
    expect(all.heldCents).toBe(10487 - 5000);
    expect(all.rows[0].detail).toBe('All paid out');
    expect(all.negativeCard).not.toBeNull();
  });

  it('no tracked order → "No orders to track yet" + "Payouts start from {date}."', () => {
    const { db } = sampleDb();
    const shop = emptyShop(db, 'Fresh Shop', '2026-12-01');
    const v = shopPayoutsView(loadModel(db, [shop.id], '2026-12'), shop.id, { asOf: '2026-12-02' });
    expect(v.empty).toEqual({ title: 'No orders to track yet', body: 'Payouts start from Dec 1, 2026.', action: 'Change start date' });
    expect(v.heldCents).toBe(0);
    const all = allShopsPayoutsView(loadModel(db, [shop.id], '2026-12'), [shop.id], { asOf: '2026-12-02' });
    expect(all.rows[0].detail).toBe('No orders yet');
    expect(all.empty?.body).toBe('Payouts start from Dec 1, 2026.');
  });

  it('imported deposit says "Imported"; note joins; deposit before Track-from is listed but not counted', () => {
    const { db, ww, model } = sampleDb();
    createDeposit(db, { shopId: ww, depositDate: '2026-11-27', amountCents: 1000, source: 'csv' });
    createDeposit(db, { shopId: ww, depositDate: '2026-11-28', amountCents: 1100, source: 'manual', note: '  weekly ' });
    createDeposit(db, { shopId: ww, depositDate: '2026-10-20', amountCents: 500, source: 'csv', note: 'old' });
    const v = shopPayoutsView(model([ww]), ww, { asOf: NOV_END, today: '2026-12-02' });
    expect(v.deposits.map((d) => [d.dateLabel, d.subtitle, d.counted])).toEqual([
      ['Nov 28', 'weekly', true],
      ['Nov 27', 'Imported', true],
      ['Nov 24', '', true],
      ['Nov 10', '', true],
      ['Oct 20', 'Imported · old · Before Nov 1 — not counted', false],
    ]);
    expect(v.heldCents).toBe(3113 - 1000 - 1100);
  });

  it('today in December: repeating "charged by Etsy" overhead of December is taken too (asOf = today)', () => {
    const { ww, model } = sampleDb();
    // The hook loads through today's month and counts up to today: Etsy Plus Dec $10.00 is charged on Dec 2.
    const v = shopPayoutsView(model([ww], '2026-12'), ww, { asOf: '2026-12-02' });
    expect(v.lines.find((l) => l.key === 'overheads')?.cents).toBe(-2000);
    expect(v.heldCents).toBe(2113);
  });
});

