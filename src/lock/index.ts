/**
 * S-24 App lock for screens and the root layout. Jest imports the inner files (lock, controller, actions).
 * Root layout plug-ins (app/_layout.tsx, coordinator — TODO(merge 2E)):
 *   const { locked } = useAppLockGate();  const cover = usePrivacyCover();
 *   wrap the stack in `lockShieldA11y(locked || cover)`, draw the lock screen over it while
 *   `isLockVisible(onboarded, locked)`, and a plain logo cover while `cover` (app switcher).
 */
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { nativeRng } from '@/backup/native';
import { db, useLive } from '@/db';
import { getSettings, type AppSettings } from '@/db/repos/settings';
import { t } from '@/i18n';

import * as A from './actions';
import { lockStore, unlockSeller, unlockWithPin } from './controller';
import { privacyCoverVisible, unlockMethod, type AuthCapability, type BiometricKind, type LockAfter, type UnlockMethod } from './lock';
import { expoAuthAdapter } from './native';
import { applyRecentsHiding, type RecentsPort } from './recents';

export {
  LOCK_AFTER_OPTIONS,
  PIN_PATTERN,
  isLockVisible,
  lockShieldA11y,
  privacyCoverVisible,
  unlockMethod,
  validateNewPin,
  type AuthCapability,
  type BiometricKind,
  type LockAfter,
  type PinError,
  type UnlockMethod,
} from './lock';
export { lockStore, withLockSuspended, type PinOutcome, type UnlockOutcome } from './controller';
export { expoAuthAdapter } from './native';
export { lockAfterLabel, lockRowSubtitle, lockSwitchLabel, unlockHint } from './text';

function useLockSettings(): Pick<AppSettings, 'appLock' | 'lockAfter' | 'appPinHash'> {
  'use no memo';
  return useLive(
    () => {
      const s = getSettings(db);
      return { appLock: s.appLock, lockAfter: s.lockAfter, appPinHash: s.appPinHash };
    },
    [],
    ['settings'],
  );
}

/** What this phone offers for unlocking; re-read when the app comes back (the seller may have set up a fingerprint). */
export function useAuthCapability(): AuthCapability | null {
  const [cap, setCap] = useState<AuthCapability | null>(null);
  useEffect(() => {
    let alive = true;
    const read = () =>
      expoAuthAdapter.capability().then((c) => {
        if (alive) setCap(c);
      });
    read();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') read();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return cap;
}

/** performance.now(): monotonic, not affected by the phone's clock settings (undefined where missing). */
function monotonicNow(): number | undefined {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : undefined;
}

/**
 * Root layout App lock gate: locks at start when App lock is on, and on return from the background after "Lock after".
 */
export function useAppLockGate(): { locked: boolean; pinBlockedUntil: number } {
  'use no memo';
  const settings = useLockSettings();
  const state = useSyncExternalStore(lockStore.subscribe, lockStore.get);
  const latest = useRef(settings);
  useEffect(() => {
    latest.current = settings;
  });

  useEffect(() => {
    lockStore.dispatch({ type: 'start', settings: latest.current });
    const sub = AppState.addEventListener('change', (s) => {
      const now = Date.now();
      const mono = monotonicNow();
      if (s === 'background') lockStore.dispatch({ type: 'background', now, mono });
      else if (s === 'active') lockStore.dispatch({ type: 'foreground', now, mono, settings: latest.current });
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!settings.appLock) lockStore.dispatch({ type: 'disabled' });
  }, [settings.appLock]);

  return { locked: state.locked, pinBlockedUntil: state.pinBlockedUntil };
}

/** `modules/system-bars` (Android only). */
const recentsPort: RecentsPort | null =
  Platform.OS === 'android' ? requireOptionalNativeModule<RecentsPort>('TallyshopSystemBars') : null;

/**
 * true while App lock is on and the app is not in front (inactive / background): the root layout draws a plain cover
 * so the app switcher shows no numbers (iOS). Android also hides the Recents thumbnail natively while App lock is on
 * (B-03, ./recents.ts) — re-applied when the app comes back (a recreated activity starts with it shown).
 */
export function usePrivacyCover(): boolean {
  'use no memo';
  const { appLock } = useLockSettings();
  const [appState, setAppState] = useState<string>(AppState.currentState ?? 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', setAppState);
    return () => sub.remove();
  }, []);
  useEffect(() => {
    void applyRecentsHiding(recentsPort, appLock);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void applyRecentsHiding(recentsPort, appLock);
    });
    return () => sub.remove();
  }, [appLock]);
  return privacyCoverVisible(appLock, appState);
}

/** Whether the lock screen is up (no AppState listeners — `useAppLockGate` runs once, in LockGate). */
export function useLocked(): boolean {
  return useSyncExternalStore(lockStore.subscribe, lockStore.get).locked;
}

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

/** Lock screen ("Tallyshop is locked" · Unlock). */
export function useLockScreen() {
  'use no memo';
  const s = useLockSettings();
  const state = useSyncExternalStore(lockStore.subscribe, lockStore.get);
  return {
    pinBlockedUntil: state.pinBlockedUntil,
    /** Unlock button: system prompt, or 'use_pin' → show the PIN pad. */
    unlock: () => unlockSeller(expoAuthAdapter, s, { prompt: t('system:lock.prompt'), cancel: t('common:actions.cancel') }),
    /** PIN pad submit. */
    submitPin: (pin: string) => unlockWithPin(pin, s),
  };
}
