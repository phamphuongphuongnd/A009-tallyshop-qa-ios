/** S-18 hook: the deposit the sheet edits (undefined for "Add deposit" or once deleted). */
import { db, useLive } from '@/db';
import type { Deposit } from '@/db/types';

import { getDeposit } from './depositService';

export function useDeposit(id: number | null): Deposit | undefined {
  'use no memo';
  return useLive(() => (id === null ? undefined : getDeposit(db, id)), [id], ['deposits']);
}
