/** S-13 Refund sheet: Full / Partial, ≤ Revenue, Restockable only Full, preview of credits (§3.3, §8.3), save. */
import { getOrderFull, removeRefund } from '@/db/repos/orders';
import { TODAY, sampleDb } from '@/features/orders/testing/sampleDb';

import {
  formFromRefund,
  isRefundFormDirty,
  loadRefundSheet,
  newRefundForm,
  refundFormReducer,
  refundPreview,
  restockableDisabled,
  saveRefundForm,
  toRefundInput,
  validateRefundForm,
  type RefundFormValues,
} from '..';

const partial = (amount: string, extra: Partial<RefundFormValues> = {}): RefundFormValues => ({ ...newRefundForm(TODAY), mode: 'partial', amount, refundDate: '2026-11-15', ...extra });

describe('S-13 rules', () => {
  const ctx = { today: TODAY, orderDate: '2026-11-11', maxCents: 5200 };

  it('partial: > 0 and ≤ Revenue — "Can\'t refund more than $52.00."', () => {
    expect(validateRefundForm(partial('52.01'), ctx)).toEqual({ amount: "Can't refund more than $52.00." });
    expect(validateRefundForm(partial('52'), ctx)).toEqual({});
    expect(validateRefundForm(partial(''), ctx)).toEqual({ amount: 'Enter the amount refunded.' });
    expect(validateRefundForm(partial('0'), ctx)).toEqual({ amount: 'Enter the amount refunded.' });
    expect(validateRefundForm(partial('ten'), ctx)).toEqual({ amount: 'Enter an amount like 12.50.' });
    // Full: no amount to check.
    expect(validateRefundForm({ ...newRefundForm(TODAY), refundDate: '2026-11-29' }, ctx)).toEqual({});
  });

  it('refund date: between the order date and today', () => {
    expect(validateRefundForm(partial('10', { refundDate: '2026-11-10' }), ctx)).toEqual({ refundDate: "The refund date can't be before the order date." });
    expect(validateRefundForm(partial('10', { refundDate: '2026-12-03' }), ctx)).toEqual({ refundDate: "The refund date can't be in the future." });
    expect(validateRefundForm(partial('10', { refundDate: '' }), ctx)).toEqual({ refundDate: 'Enter the refund date.' });
    expect(validateRefundForm(partial('10', { returnLabel: '-1' }), ctx)).toEqual({ returnLabel: 'Enter an amount like 12.50.' });
  });

  it('Restockable only with a Full refund (switching to Partial turns it off)', () => {
    let v = refundFormReducer(newRefundForm(TODAY), { type: 'setRestockable', value: true });
    expect(v.restockable).toBe(true);
    v = refundFormReducer(v, { type: 'setMode', mode: 'partial' });
    expect([v.restockable, restockableDisabled(v)]).toEqual([false, true]);
    expect(refundFormReducer(v, { type: 'setRestockable', value: true }).restockable).toBe(false);
    expect(toRefundInput({ ...v, restockable: true, amount: '5' }, 5200)).toMatchObject({ full: false, restockable: false, amountCents: 500 });
    expect(toRefundInput(newRefundForm(TODAY), 4800)).toMatchObject({ full: true, amountCents: 4800, returnLabelOnEtsy: true });
  });

  it('dirty flag: "Edit refund" opened and closed is not a change', () => {
    const v = formFromRefund({ full: false, amountCents: 1000, refundDate: '2026-11-15', restockable: false, returnLabelCents: 0, returnLabelOnEtsy: false });
    expect(v).toEqual({ mode: 'partial', amount: '10.00', refundDate: '2026-11-15', restockable: false, returnLabel: '', returnLabelOnEtsy: false });
    expect(isRefundFormDirty({ ...v, amount: '10' }, v)).toBe(false);
    expect(isRefundFormDirty({ ...v, amount: '10.01' }, v)).toBe(true);
    expect(isRefundFormDirty(refundFormReducer(v, { type: 'setMode', mode: 'full' }), v)).toBe(true);
  });
});

describe('S-13 preview (engine previewRefund)', () => {
  it('3408 partial $10.00: "transaction $0.65 · processing $0.37 · Offsite $1.50", profit $20.60 → $13.12', () => {
    const s = sampleDb();
    const id = s.orderId('3408');
    removeRefund(s.db, id);
    const p = refundPreview(s.model([s.ww]), id, partial('10.00'))!;
    expect(p.creditsLine).toBe('Etsy credits back: transaction $0.65 · processing $0.37 · Offsite $1.50');
    expect(p.profitLine).toBe('Profit before ads changes: $20.60 → $13.12');
    expect([p.creditsCents, p.profitBeforeCents, p.profitAfterCents]).toEqual([252, 2060, 1312]);
  });

  it('8806 full + restockable: credits $4.91 (no Offsite part), profit −$11.70', () => {
    const s = sampleDb();
    const id = s.orderId('8806');
    removeRefund(s.db, id);
    const p = refundPreview(s.model([s.sb]), id, { ...newRefundForm(TODAY), refundDate: '2026-11-29', restockable: true })!;
    expect(p.creditsLine).toBe('Etsy credits back: transaction $3.12 · processing $1.79');
    expect([p.creditsCents, p.profitAfterCents]).toEqual([491, -1170]);
    expect(p.profitLine).toBe('Profit before ads changes: $19.39 → −$11.70');
  });

  it('editing the saved refund replaces it in the preview; invalid amount → no preview', () => {
    const s = sampleDb();
    const id = s.orderId('3408');
    const model = s.model([s.ww]);
    const sheet = loadRefundSheet(s.db, model, id, TODAY)!;
    expect(sheet.values).toMatchObject({ mode: 'partial', amount: '10.00' });
    const p = refundPreview(model, id, { ...sheet.values, amount: '20' }, sheet.existingRefundId)!;
    expect(p.profitBeforeCents).toBe(1312);
    expect(p.creditsCents).toBe(130 + 74 + 300);
    expect(refundPreview(model, id, { ...sheet.values, amount: '60' }, sheet.existingRefundId)).toBeNull();
    expect(refundPreview(model, id, { ...sheet.values, amount: 'x' }, sheet.existingRefundId)).toBeNull();
    expect(refundPreview(model, 999999, sheet.values)).toBeNull();
  });
});

describe('S-13 save', () => {
  it('new full refund on 3401 → amount = Revenue, full, restockable', () => {
    const s = sampleDb();
    const id = s.orderId('3401');
    const model = s.model([s.ww]);
    const sheet = loadRefundSheet(s.db, model, id, TODAY)!;
    expect(sheet).toMatchObject({ revenueCents: 2899, orderDate: '2026-11-02', existingRefundId: undefined, values: { mode: 'full', refundDate: TODAY } });
    const v = refundFormReducer({ ...sheet.values, refundDate: '2026-11-20' }, { type: 'setRestockable', value: true });
    expect(saveRefundForm(s.db, sheet, v, TODAY)).toEqual({ ok: true });
    expect(getOrderFull(s.db, id)!.refund).toMatchObject({ full: true, amountCents: 2899, restockable: true, refundDate: '2026-11-20', returnLabelOnEtsy: true });
    expect(s.model([s.ww]).orderResultById.get(id)!.fullyRefunded).toBe(true);
  });

  it('too much → error, first field, nothing saved', () => {
    const s = sampleDb();
    const id = s.orderId('3401');
    const sheet = loadRefundSheet(s.db, s.model([s.ww]), id, TODAY)!;
    expect(saveRefundForm(s.db, sheet, partial('29.00'), TODAY)).toEqual({ ok: false, errors: { amount: "Can't refund more than $28.99." }, firstError: 'amount' });
    expect(getOrderFull(s.db, id)!.refund).toBeNull();
  });

  it('"Edit refund" saves over the old one (one refund per order), return label kept', () => {
    const s = sampleDb();
    const id = s.orderId('3408');
    const sheet = loadRefundSheet(s.db, s.model([s.ww]), id, TODAY)!;
    expect(saveRefundForm(s.db, sheet, { ...sheet.values, amount: '15', returnLabel: '4.50', returnLabelOnEtsy: true }, TODAY)).toEqual({ ok: true });
    expect(getOrderFull(s.db, id)!.refund).toMatchObject({ full: false, amountCents: 1500, returnLabelCents: 450, returnLabelOnEtsy: true });
    expect(loadRefundSheet(s.db, s.model([s.ww]), 999999, TODAY)).toBeUndefined();
  });
});
