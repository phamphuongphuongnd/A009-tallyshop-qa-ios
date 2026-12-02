import { listFeeSchedules } from '@/db/repos/feeSchedules';
import { createListing } from '@/db/repos/listings';
import { createOrder } from '@/db/repos/orders';
import { createShop } from '@/db/repos/shops';
import { makeTestDb } from '@/db/testing/testDb';
import type { AppDb } from '@/db/types';
import { buildModel, monthPeriod, shopInPeriod } from '@/engine';
import { loadEngineData } from '@/db/toEngine';

import {
  CUSTOM_LABEL,
  deleteFeeVersion,
  feeFormOf,
  feeVersionRows,
  newFeeVersionForm,
  planFeeDelete,
  planFeeSave,
  saveFeeVersion,
  shopFeeSummary,
  usDefaultsForm,
  validateFeeForm,
} from '../feeService';

const TODAY = '2026-12-02';

function setup(): { db: AppDb; shopId: number } {
  const db = makeTestDb();
  const shop = createShop(db, { name: 'A', trackFrom: '2026-01-01' });
  const l = createListing(db, { shopId: shop.id, name: 'Candle', unitCostCents: 500 });
  const day = (d: string) => createOrder(db, { shopId: shop.id, orderDate: d, items: [{ listingId: l.id, qty: 1, unitPriceCents: 2000 }] });
  ['2026-10-05', '2026-11-01', '2026-11-15', '2026-12-01', '2026-12-02', '2027-01-03'].forEach(day);
  return { db, shopId: shop.id };
}

const base = (db: AppDb, shopId: number) => listFeeSchedules(db, shopId)[0];

describe('S-20 list', () => {
  it('base version "US standard · from the beginning", dated versions with a short date', () => {
    const { db, shopId } = setup();
    saveFeeVersion(db, shopId, { ...newFeeVersionForm(db, shopId, '2027-01-01'), txnBp: 700 });
    const rows = feeVersionRows(db, shopId, TODAY);
    expect(rows.map((r) => [r.label, r.fromText, r.current, r.canDelete])).toEqual([
      ['US standard', null, true, false],
      [CUSTOM_LABEL, 'Jan 1, 2027', false, true],
    ]);
    expect(shopFeeSummary(db, shopId, TODAY)).toEqual({ label: 'US standard', from: null, fromText: null });
    expect(shopFeeSummary(db, shopId, '2027-02-01')?.fromText).toBe('Jan 1, 2027');
  });
});

describe('S-20a editor', () => {
  it('validates rates 0–100 %, money ≥ 0, date required / valid / free', () => {
    const { db, shopId } = setup();
    const f = newFeeVersionForm(db, shopId, '2027-01-01');
    expect(validateFeeForm(db, shopId, f)).toEqual({});
    const e = validateFeeForm(db, shopId, { ...f, txnBp: 10001, procBp: null, offsiteBp: -1, procFixedCents: null, renewalCents: -5, effectiveFrom: '2027-02-30' });
    expect(e).toEqual({
      txnBp: { code: 'percentRange' },
      procBp: { code: 'percentRange' },
      offsiteBp: { code: 'percentRange' },
      procFixedCents: { code: 'amountRequired' },
      renewalCents: { code: 'amountNegative' },
      effectiveFrom: { code: 'dateInvalid' },
    });
    expect(validateFeeForm(db, shopId, { ...f, effectiveFrom: null }).effectiveFrom?.code).toBe('feeDateRequired');
    saveFeeVersion(db, shopId, f);
    expect(validateFeeForm(db, shopId, f).effectiveFrom?.code).toBe('feeDateTaken');
    // The base version keeps "from the beginning".
    const b = base(db, shopId);
    expect(validateFeeForm(db, shopId, feeFormOf(b), b.id)).toEqual({});
    expect(validateFeeForm(db, shopId, { ...feeFormOf(b), effectiveFrom: '2026-01-01' }, b.id).effectiveFrom?.code).toBe('baseFeeVersion');
  });

  it('new version from a date: starts from the version in force; counts orders from that date', () => {
    const { db, shopId } = setup();
    const f = newFeeVersionForm(db, shopId, '2026-12-01');
    expect(f).toMatchObject({ txnBp: 650, procBp: 300, procFixedCents: 25, offsiteBp: 1500, effectiveFrom: '2026-12-01' });
    // Same rates → nothing to recalculate.
    expect(planFeeSave(db, shopId, f)).toEqual({ count: 0, firstDate: null });
    expect(planFeeSave(db, shopId, { ...f, txnBp: 700 })).toEqual({ count: 3, firstDate: '2026-12-01' });
    const r = saveFeeVersion(db, shopId, { ...f, txnBp: 700 });
    expect(r.ok && r.value.recalculated).toBe(3);
    expect(r.ok && r.value.version.label).toBe(CUSTOM_LABEL);
  });

  it('editing an old version counts only the orders it covers ("Recalculate N orders?")', () => {
    const { db, shopId } = setup();
    saveFeeVersion(db, shopId, { ...newFeeVersionForm(db, shopId, '2026-12-01'), txnBp: 700 });
    const b = base(db, shopId);
    expect(planFeeSave(db, shopId, { ...feeFormOf(b), procBp: 350 }, b.id)).toEqual({ count: 3, firstDate: '2026-10-05' });
    // Moving the dated version earlier: orders from Nov 15 switch.
    const v = listFeeSchedules(db, shopId)[1];
    expect(planFeeSave(db, shopId, { ...feeFormOf(v), effectiveFrom: '2026-11-10' }, v.id)).toEqual({ count: 1, firstDate: '2026-11-15' });
    const r = saveFeeVersion(db, shopId, { ...feeFormOf(v), effectiveFrom: '2026-11-10' }, v.id);
    expect(r.ok && r.value.recalculated).toBe(1);
    expect(listFeeSchedules(db, shopId)[1].effectiveFrom).toBe('2026-11-10');
  });

  it('the saved rates reach the engine (order fees follow the version)', () => {
    const { db, shopId } = setup();
    const before = shopInPeriod(buildModel(loadEngineData(db, { throughMonth: '2026-12' })), shopId, monthPeriod('2026-12'));
    saveFeeVersion(db, shopId, { ...newFeeVersionForm(db, shopId, '2026-12-02'), txnBp: 1650 });
    const after = shopInPeriod(buildModel(loadEngineData(db, { throughMonth: '2026-12' })), shopId, monthPeriod('2026-12'));
    // One order on Dec 2: $20 × (16.5 − 6.5) % = $2.00 more transaction fee.
    expect(after.txnFee - before.txnFee).toBe(200);
  });

  it('reset to US defaults fills the form; saving it back to defaults labels it US standard', () => {
    const { db, shopId } = setup();
    const b = base(db, shopId);
    saveFeeVersion(db, shopId, { ...feeFormOf(b), txnBp: 900 }, b.id);
    expect(base(db, shopId).label).toBe(CUSTOM_LABEL);
    const f = usDefaultsForm(db, shopId, null);
    expect(f).toMatchObject({ txnBp: 650, effectiveFrom: null });
    expect(planFeeSave(db, shopId, f, b.id).count).toBe(6);
    saveFeeVersion(db, shopId, f, b.id);
    expect(base(db, shopId).label).toBe('US standard');
  });

  it('deleting a dated version: orders fall back; the base version cannot be deleted', () => {
    const { db, shopId } = setup();
    const r = saveFeeVersion(db, shopId, { ...newFeeVersionForm(db, shopId, '2027-01-01'), txnBp: 700 });
    const id = r.ok ? r.value.version.id : -1;
    expect(planFeeDelete(db, shopId, id)).toEqual({ count: 1, firstDate: '2027-01-03' });
    expect(deleteFeeVersion(db, shopId, id)).toEqual({ ok: true, value: { recalculated: 1 } });
    expect(deleteFeeVersion(db, shopId, base(db, shopId).id)).toEqual({ ok: false, errors: { form: { code: 'baseFeeVersion' } } });
  });
});
