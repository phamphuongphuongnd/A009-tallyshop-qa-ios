/**
 * S-18 Deposit editor — save / delete through the deposits repository (product.md §5 S-18).
 * - Amount must be > $0.00, date a real ISO day.
 * - Same shop + date + amount already saved → `{ kind: 'duplicate', message }` ("A $120.00 deposit on Nov 24 already
 *   exists. Add another?"); the sheet asks, then calls again with `allowDuplicate: true`.
 * - Delete returns the row; `restoreDeposit` puts it back with the same id (snackbar Undo).
 * Imports the repository file, not `@/db` (that index opens the phone database — Jest uses `makeTestDb()`).
 */
import { createDeposit, deleteDeposit, findSameDeposit, listDeposits, updateDeposit } from '@/db/repos/entries';
import type { AppDb, Deposit } from '@/db/types';
import { isIsoDate, type IsoDate } from '@/engine';
import { t } from '@/i18n';
import { formatMoney, formatShortDate } from '@/pdf/format';

export interface DepositDraft {
  shopId: number;
  depositDate: IsoDate;
  amountCents: number;
  note?: string | null;
}

export type DepositField = 'date' | 'amount';
export type DepositErrors = Partial<Record<DepositField, string>>;

export type SaveDepositResult =
  | { kind: 'saved'; deposit: Deposit }
  | { kind: 'invalid'; errors: DepositErrors }
  | { kind: 'duplicate'; existing: Deposit; message: string };

/** Field errors in screen order (date, amount); empty object = valid. */
export function validateDeposit(d: Pick<DepositDraft, 'depositDate' | 'amountCents'>): DepositErrors {
  const errors: DepositErrors = {};
  if (!d.depositDate || !isIsoDate(d.depositDate)) errors.date = t('payouts:s18.errors.date');
  if (!Number.isInteger(d.amountCents) || d.amountCents <= 0) errors.amount = t('payouts:s18.errors.amount');
  return errors;
}

/** "A $120.00 deposit on Nov 24 already exists. Add another?" */
export function duplicateMessage(d: Pick<DepositDraft, 'depositDate' | 'amountCents'>, today?: IsoDate): string {
  return t('payouts:s18.duplicate', { amount: formatMoney(d.amountCents), date: formatShortDate(d.depositDate, today) });
}

/** Another deposit of the shop on the same day with the same amount (the one being edited excluded). */
export function findDuplicate(db: AppDb, d: DepositDraft, exceptId?: number): Deposit | undefined {
  return findSameDeposit(db, { shopId: d.shopId, depositDate: d.depositDate, amountCents: d.amountCents, exceptId });
}

const cleanNote = (n: string | null | undefined) => (n?.trim() ? n.trim() : null);

/**
 * Create (no `id`) or update a deposit. A manual edit keeps the row's source ("Imported" stays imported).
 * `today` only picks "Nov 24" vs "Nov 24, 2025" in the duplicate question.
 */
export function saveDeposit(
  db: AppDb,
  draft: DepositDraft,
  opts: { id?: number; allowDuplicate?: boolean; today?: IsoDate } = {},
): SaveDepositResult {
  const errors = validateDeposit(draft);
  if (Object.keys(errors).length > 0) return { kind: 'invalid', errors };
  if (!opts.allowDuplicate) {
    const existing = findDuplicate(db, draft, opts.id);
    if (existing) return { kind: 'duplicate', existing, message: duplicateMessage(draft, opts.today) };
  }
  const fields = { depositDate: draft.depositDate, amountCents: draft.amountCents, note: cleanNote(draft.note) };
  if (opts.id === undefined) {
    return { kind: 'saved', deposit: createDeposit(db, { shopId: draft.shopId, source: 'manual', ...fields }) };
  }
  updateDeposit(db, opts.id, fields);
  const saved = getDeposit(db, opts.id);
  if (!saved) throw new Error(`deposit ${opts.id} not found`);
  return { kind: 'saved', deposit: saved };
}

/** The sheet opened on an existing deposit (route /payouts/deposits/[id]: the shop comes from the row). */
export function getDeposit(db: AppDb, id: number): Deposit | undefined {
  return listDeposits(db).find((d) => d.id === id);
}

/** Swipe / "Delete": returns the removed row for Undo (undefined when it was already gone). */
export function removeDeposit(db: AppDb, id: number): Deposit | undefined {
  return deleteDeposit(db, id);
}

/** Snackbar Undo: the same row back (same id, source, created_at). */
export function restoreDeposit(db: AppDb, row: Deposit): Deposit {
  return createDeposit(db, row);
}
