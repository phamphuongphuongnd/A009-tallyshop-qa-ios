/**
 * S-24 App lock screen state + actions (only S-24 imports this; kept out of `@/lock` so the startup path — LockGate —
 * doesn't load the backup native module, cold start).
 */
import { nativeRng } from '@/backup/native';
import { db } from '@/db/client';

import * as A from './actions';
import { useAuthCapability, useLockSettings } from './index';
import { unlockMethod, type BiometricKind, type LockAfter, type UnlockMethod } from './lock';

/** S-24 screen state + actions. */
export function useAppLockSettings() {
  'use no memo';
  const s = useLockSettings();
  const cap = useAuthCapability();
  const method: UnlockMethod | null = cap ? unlockMethod(cap, s) : null;
  return {
    appLock: s.appLock,
    lockAfter: s.lockAfter,
    capability: cap,
    biometric: (cap?.biometric ?? null) as BiometricKind | null,
    /** 'pin' / 'needs_pin' = this phone uses the app PIN (no biometrics). */
    method,
    /** Switch on: 'needs_pin' → show "Set a PIN" (4–6 digits twice), then `setPin(pin, again, true)`. */
    enable: () => (cap ? A.enableAppLock(db, cap) : ('needs_pin' as const)),
    /** Switch off: 'needs_pin' → ask the app PIN, call again with it. */
    disable: (pin?: string) => (cap ? A.disableAppLock(db, cap, pin) : Promise.resolve('needs_pin' as const)),
    setPin: (pin: string, again: string, enableLock = false) => A.setAppPin(db, pin, again, nativeRng, { enableLock }),
    setLockAfter: (v: LockAfter) => A.setLockAfter(db, v),
  };
}
