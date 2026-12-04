import { armDepositDraft, clearDepositDraft, depositDraftKey, keepDepositDraft, takeDepositDraft } from '../depositDraft';

const values = { shopId: 1, depositDate: '2026-12-04', amountCents: 12_345, note: 'weekly' };

beforeEach(clearDepositDraft);

describe('Deposit draft (B-45, a swiped-away sheet)', () => {
  it('comes back once, only after Restore, only for the same sheet', () => {
    keepDepositDraft(depositDraftKey(7), values);
    expect(takeDepositDraft('7')).toBeNull(); // opened some other way: not restored
    armDepositDraft();
    expect(takeDepositDraft('new')).toBeNull(); // another sheet
    expect(takeDepositDraft('7')).toEqual(values);
    expect(takeDepositDraft('7')).toBeNull(); // once
  });

  it('a newer draft replaces the older one and cancels a pending Restore', () => {
    keepDepositDraft('new', values);
    armDepositDraft();
    keepDepositDraft('new', { ...values, note: 'later' });
    expect(takeDepositDraft('new')).toBeNull();
    armDepositDraft();
    expect(takeDepositDraft('new')?.note).toBe('later');
  });

  it('keys: new vs id', () => {
    expect(depositDraftKey(null)).toBe('new');
    expect(depositDraftKey(42)).toBe('42');
  });
});
