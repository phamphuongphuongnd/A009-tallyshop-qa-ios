/** S-18 deposit editor service (product.md §5 S-18). */
import { sql } from 'drizzle-orm';

import { listDeposits } from '@/db/repos/entries';

import { sampleDb } from '../__fixtures__/sample';
import { duplicateMessage, getDeposit, removeDeposit, restoreDeposit, saveDeposit, validateDeposit } from '../depositService';
import { shopPayoutsView } from '../payoutsView';

const TODAY = '2026-12-02';

describe('S-18 validation', () => {
  it('amount must be > $0.00 and whole cents; date must be a real ISO day', () => {
    expect(validateDeposit({ depositDate: '2026-11-24', amountCents: 12000 })).toEqual({});
    expect(validateDeposit({ depositDate: '2026-11-24', amountCents: 0 })).toEqual({ amount: 'Enter an amount above $0.00.' });
    expect(validateDeposit({ depositDate: '2026-11-24', amountCents: -100 }).amount).toBeDefined();
    expect(validateDeposit({ depositDate: '2026-11-24', amountCents: 12.5 }).amount).toBeDefined();
    expect(validateDeposit({ depositDate: '', amountCents: 100 })).toEqual({ date: 'Enter a date.' });
    expect(validateDeposit({ depositDate: '2026-13-01', amountCents: 100 }).date).toBeDefined();
  });

  it('invalid draft is not saved', () => {
    const { db, ww } = sampleDb();
    const before = listDeposits(db, { shopIds: [ww] }).length;
    const r = saveDeposit(db, { shopId: ww, depositDate: '2026-11-25', amountCents: 0 });
    expect(r.kind).toBe('invalid');
    expect(listDeposits(db, { shopIds: [ww] })).toHaveLength(before);
  });
});

describe('S-18 duplicate check', () => {
  it('same shop + day + amount → "A $120.00 deposit on Nov 24 already exists. Add another?"', () => {
    const { db, ww } = sampleDb();
    const r = saveDeposit(db, { shopId: ww, depositDate: '2026-11-24', amountCents: 12000 }, { today: TODAY });
    expect(r.kind).toBe('duplicate');
    if (r.kind !== 'duplicate') return;
    expect(r.message).toBe('A $120.00 deposit on Nov 24 already exists. Add another?');
    expect(r.existing.amountCents).toBe(12000);
    expect(listDeposits(db, { shopIds: [ww] })).toHaveLength(2);
  });

  it('"Add another" saves a second one', () => {
    const { db, ww } = sampleDb();
    const r = saveDeposit(db, { shopId: ww, depositDate: '2026-11-24', amountCents: 12000 }, { allowDuplicate: true });
    expect(r.kind).toBe('saved');
    expect(listDeposits(db, { shopIds: [ww] })).toHaveLength(3);
  });

  it('another shop, another day or another amount is not a duplicate', () => {
    const { db, ww, sb } = sampleDb();
    expect(saveDeposit(db, { shopId: sb, depositDate: '2026-11-24', amountCents: 12000 }).kind).toBe('saved');
    expect(saveDeposit(db, { shopId: ww, depositDate: '2026-11-25', amountCents: 12000 }).kind).toBe('saved');
    expect(saveDeposit(db, { shopId: ww, depositDate: '2026-11-24', amountCents: 12001 }).kind).toBe('saved');
  });

  it('editing a deposit without changing it is not a duplicate of itself', () => {
    const { db, ww } = sampleDb();
    const nov24 = listDeposits(db, { shopIds: [ww] }).find((d) => d.depositDate === '2026-11-24');
    if (!nov24) throw new Error('missing');
    const r = saveDeposit(db, { shopId: ww, depositDate: '2026-11-24', amountCents: 12000, note: 'checked' }, { id: nov24.id });
    expect(r.kind).toBe('saved');
    expect(getDeposit(db, nov24.id)?.note).toBe('checked');
    // …but moving it onto the Nov 10 $90.00 one is.
    const r2 = saveDeposit(db, { shopId: ww, depositDate: '2026-11-10', amountCents: 9000 }, { id: nov24.id, today: TODAY });
    expect(r2.kind).toBe('duplicate');
  });

  it('another year in the question carries the year', () => {
    expect(duplicateMessage({ depositDate: '2025-11-24', amountCents: 123456 }, TODAY)).toBe(
      'A $1,234.56 deposit on Nov 24, 2025 already exists. Add another?',
    );
  });
});

describe('S-18 save / delete / Undo', () => {
  it('new deposit: manual, note trimmed (blank → null), Held drops by the amount', () => {
    const { db, ww, model } = sampleDb();
    const r = saveDeposit(db, { shopId: ww, depositDate: '2026-11-29', amountCents: 1500, note: '   ' });
    expect(r.kind).toBe('saved');
    if (r.kind !== 'saved') return;
    expect(r.deposit).toMatchObject({ shopId: ww, depositDate: '2026-11-29', amountCents: 1500, note: null, source: 'manual' });
    expect(shopPayoutsView(model([ww]), ww, { asOf: '2026-11-30' }).heldCents).toBe(3113 - 1500);
  });

  it('edit keeps the source of an imported deposit', () => {
    const { db, ww } = sampleDb();
    const r = saveDeposit(db, { shopId: ww, depositDate: '2026-11-29', amountCents: 1500 });
    if (r.kind !== 'saved') throw new Error('not saved');
    db.run(sql`UPDATE deposits SET source = 'csv' WHERE id = ${r.deposit.id}`);
    const r2 = saveDeposit(db, { shopId: ww, depositDate: '2026-11-29', amountCents: 1600, note: ' fixed ' }, { id: r.deposit.id });
    expect(r2.kind === 'saved' && r2.deposit).toMatchObject({ amountCents: 1600, note: 'fixed', source: 'csv' });
  });

  it('delete returns the row; Undo puts the same row back (same id) and Held is $31.13 again', () => {
    const { db, ww, model } = sampleDb();
    const nov10 = listDeposits(db, { shopIds: [ww] }).find((d) => d.depositDate === '2026-11-10');
    if (!nov10) throw new Error('missing');
    const removed = removeDeposit(db, nov10.id);
    expect(removed).toEqual(nov10);
    expect(shopPayoutsView(model([ww]), ww, { asOf: '2026-11-30' }).heldCents).toBe(3113 + 9000);
    expect(removeDeposit(db, nov10.id)).toBeUndefined();
    if (!removed) return;
    expect(restoreDeposit(db, removed)).toEqual(nov10);
    expect(shopPayoutsView(model([ww]), ww, { asOf: '2026-11-30' }).heldCents).toBe(3113);
  });
});
