import type { DepositFormValues } from './components/DepositForm';

/**
 * B-45 (Android): a Deposit sheet swiped away with unsaved changes is closed for good — the changes wait here for
 * "Restore" in the snackbar that follows. Kept in memory only (not in the database, not across app restarts), one draft.
 */
let lost: { key: string; values: DepositFormValues } | null = null;
let armed = false;

export const depositDraftKey = (id: number | null) => (id === null ? 'new' : String(id));

export function keepDepositDraft(key: string, values: DepositFormValues): void {
  lost = { key, values };
  armed = false;
}

/** "Restore" was tapped: the next sheet opened on the same deposit starts from the draft. */
export function armDepositDraft(): void {
  armed = lost !== null;
}

/** The draft for this sheet, once, only after "Restore". */
export function takeDepositDraft(key: string): DepositFormValues | null {
  if (!armed || !lost || lost.key !== key) return null;
  const values = lost.values;
  lost = null;
  armed = false;
  return values;
}

export function clearDepositDraft(): void {
  lost = null;
  armed = false;
}
