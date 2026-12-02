/**
 * App lock at runtime: one store for the whole app (the root layout's gate reads it), plus the unlock actions.
 * Pure transitions live in lock.ts; the phone prompt in native.ts.
 */
import type { AppSettings } from '@/db/repos/settings';

import { INITIAL_LOCK, unlockMethod, lockReducer, verifyPin, type LockEvent, type LockState } from './lock';
import type { AuthAdapter, AuthResult } from './native';

type Listener = () => void;

export function createLockStore(initial: LockState = INITIAL_LOCK) {
  let state = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => state,
    dispatch(e: LockEvent) {
      const next = lockReducer(state, e);
      if (next === state) return;
      state = next;
      listeners.forEach((l) => l());
    },
    subscribe(l: Listener) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}
export type LockStore = ReturnType<typeof createLockStore>;

/** The app's lock store. */
export const lockStore = createLockStore();

/**
 * Run a system sheet we open (share sheet, document / folder picker, camera, print) without it counting as leaving the
 * app — "Lock after: Immediately" would otherwise lock the seller out after every share.
 */
export async function withLockSuspended<T>(fn: () => Promise<T>, store: LockStore = lockStore): Promise<T> {
  store.dispatch({ type: 'suspend' });
  try {
    return await fn();
  } finally {
    store.dispatch({ type: 'resume' });
  }
}

export type UnlockOutcome = AuthResult | 'use_pin' | 'no_method';

/**
 * "Unlock" on the lock screen. 'use_pin' = this phone uses the app PIN: show the PIN pad and call `unlockWithPin`.
 * Biometrics removed after the lock was turned on (no app PIN either): the phone's own passcode through the system
 * prompt; a phone with no screen lock at all has nothing left to check → unlocked, 'no_method' (S-24 then shows the
 * lock as needing a PIN). Removing the screen lock needs the phone's passcode, so this opens nothing new.
 */
export async function unlockSeller(
  adapter: AuthAdapter,
  settings: Pick<AppSettings, 'appPinHash'>,
  text: { prompt: string; cancel: string },
  store: LockStore = lockStore,
): Promise<UnlockOutcome> {
  const cap = await adapter.capability();
  const method = unlockMethod(cap, settings);
  if (method === 'pin') return 'use_pin';
  if (method === 'needs_pin' && !cap.deviceSecure) {
    store.dispatch({ type: 'unlocked' });
    return 'no_method';
  }
  // A prompt the system dropped without answering would block the next one (A006 B-53).
  await adapter.cancel();
  const r = await withLockSuspended(() => adapter.authenticate(text.prompt, text.cancel), store);
  if (r === 'success') store.dispatch({ type: 'unlocked' });
  return r;
}

export type PinOutcome = 'success' | 'wrong' | 'blocked';

/** PIN pad submit. Wrong PINs in a row block entry for a while (`pinBlockedUntil`, shown as a countdown). */
export async function unlockWithPin(
  pin: string,
  settings: Pick<AppSettings, 'appPinHash'>,
  now: number = Date.now(),
  store: LockStore = lockStore,
): Promise<PinOutcome> {
  if (store.get().pinBlockedUntil > now) return 'blocked';
  if (await verifyPin(pin, settings.appPinHash)) {
    store.dispatch({ type: 'unlocked' });
    return 'success';
  }
  store.dispatch({ type: 'pin_failed', now });
  return 'wrong';
}
