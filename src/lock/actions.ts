/**
 * S-24 App lock setting changes (take the database so Jest runs them; ./index.ts binds them to the phone).
 */
import type { Rng } from '@/backup/format';
import { getSettings, updateSettings } from '@/db/repos/settings';
import type { AppDb } from '@/db/types';

import { canEnableLock, hashPin, turnOffNeedsPin, unlockMethod, validateNewPin, verifyPin, type AuthCapability, type LockAfter, type PinError } from './lock';

/**
 * S-24 switch on. Needs a way to unlock: 'needs_pin' tells the screen to set a PIN first (phone without biometrics) —
 * then `setAppPin(…, { enableLock: true })`.
 */
export function enableAppLock(db: AppDb, cap: AuthCapability): 'ok' | 'needs_pin' {
  if (!canEnableLock(cap, getSettings(db))) return 'needs_pin';
  updateSettings(db, { appLock: true });
  return 'ok';
}

/**
 * S-24 switch off. On a phone that unlocks with the app PIN, the PIN is asked first (`pin`); a wrong one leaves the
 * lock on. Off also forgets the app PIN.
 */
export async function disableAppLock(db: AppDb, cap: AuthCapability, pin?: string): Promise<'ok' | 'needs_pin' | 'wrong_pin'> {
  const s = getSettings(db);
  if (turnOffNeedsPin(unlockMethod(cap, s), s.appPinHash)) {
    if (pin === undefined) return 'needs_pin';
    if (!(await verifyPin(pin, s.appPinHash))) return 'wrong_pin';
  }
  updateSettings(db, { appLock: false, appPinHash: null });
  return 'ok';
}

/** S-24 app PIN (phones without biometrics). Saves only the salted hash. */
export async function setAppPin(db: AppDb, pin: string, confirm: string, rng: Rng, opts: { enableLock?: boolean } = {}): Promise<PinError | null> {
  const err = validateNewPin(pin, confirm);
  if (err) return err;
  const appPinHash = await hashPin(pin, rng(16));
  updateSettings(db, { appPinHash, ...(opts.enableLock ? { appLock: true } : {}) });
  return null;
}

/** S-24 "Lock after". */
export function setLockAfter(db: AppDb, v: LockAfter): void {
  updateSettings(db, { lockAfter: v });
}
