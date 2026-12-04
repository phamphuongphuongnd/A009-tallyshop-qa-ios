/**
 * Step 5 (A13, c294081):
 * B-43 the lock must hide what is open behind it (a native sheet route lives in the same window as the screens): while
 *      locked the app tree is invisible + untouchable and an opaque cover is drawn; the Modal with the lock screen sits on top.
 * B-44 the biometric prompt opens by itself when the lock screen comes up and when the app returns to the front while
 *      locked; the Unlock button only retries after a cancel.
 */
import { act } from 'react';
import { AppState, StyleSheet, Text } from 'react-native';

import { cleanup, db, render, resetDb, text } from '@/features/shops/testing/screenHarness';
import { updateSettings } from '@/db/repos/settings';
import { createShop } from '@/db/repos/shops';
import { lockStore } from '@/lock/controller';
import { AUTO_UNLOCK_DELAY_MS } from '@/lock/autoUnlock';
import { IOS_MODAL_SETTLE_MS } from '@/lock/settle';
import { t } from '@/i18n';

const mockAuth = {
  level: 3, // BIOMETRIC_STRONG
  types: [1], // FINGERPRINT
  authenticateAsync: jest.fn(),
  cancelAuthenticate: jest.fn(async () => {}),
};
jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: async () => mockAuth.level,
  supportedAuthenticationTypesAsync: async () => mockAuth.types,
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 },
  authenticateAsync: (...a: unknown[]) => mockAuth.authenticateAsync(...a),
  cancelAuthenticate: () => mockAuth.cancelAuthenticate(),
}));

/* eslint-disable import/first */
import { LockGate } from '../screens/LockGate';
/* eslint-enable import/first */

// AppState with a registry that honours remove(), so the test can send background / active to the components alive now.
type Listener = (s: string) => void;
const listeners = new Set<Listener>();
let appStateNow = 'active';
function sendAppState(s: 'background' | 'active') {
  appStateNow = s;
  act(() => {
    [...listeners].forEach((l) => l(s));
  });
}

/** Jest runs as iOS: the prompt waits for the modal to settle there. */
const PROMPT_DELAY = Math.max(AUTO_UNLOCK_DELAY_MS, IOS_MODAL_SETTLE_MS);
const WAIT = PROMPT_DELAY + 100;

async function settle(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

const tree = (root: ReturnType<typeof render>, testID: string) => root.container.queryAll((n) => n.props.testID === testID, { matchDeepestOnly: true });

function mount() {
  return render(
    <LockGate>
      <Text>NET PROFIT $1,004.59</Text>
    </LockGate>,
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  listeners.clear();
  appStateNow = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, l: Listener) => {
    listeners.add(l);
    return { remove: () => void listeners.delete(l) };
  }) as never);
  Object.defineProperty(AppState, 'currentState', { configurable: true, get: () => appStateNow });
  mockAuth.level = 3;
  mockAuth.types = [1];
  mockAuth.authenticateAsync.mockReset();
  mockAuth.cancelAuthenticate.mockClear();
  mockAuth.authenticateAsync.mockResolvedValue({ success: false, error: 'user_cancel' });
  resetDb();
  updateSettings(db, { onboarded: true, appLock: true, lockAfter: 'immediately' });
  createShop(db, { name: 'Mine', trackFrom: '2026-01-01' });
  lockStore.dispatch({ type: 'disabled' });
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('B-43 the lock covers what is open', () => {
  it('unlocked: the app is visible and touchable, no cover', async () => {
    updateSettings(db, { appLock: false });
    const root = mount();
    await settle(50);
    const shield = tree(root, 'lock-shield')[0];
    expect(StyleSheet.flatten(shield.props.style).opacity).toBeUndefined();
    expect(shield.props.pointerEvents).toBe('auto');
    expect(tree(root, 'lock-cover')).toHaveLength(0);
  });

  it('locked (cold start): the app tree is invisible and untouchable, the opaque cover is up, the lock screen says so', async () => {
    const root = mount();
    await settle(50);
    expect(lockStore.get().locked).toBe(true);
    const shield = tree(root, 'lock-shield')[0];
    expect(StyleSheet.flatten(shield.props.style).opacity).toBe(0);
    expect(shield.props.pointerEvents).toBe('none');
    expect(shield.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(tree(root, 'lock-cover')).toHaveLength(1);
    expect(text(root)).toContain(t('ui:lock.title'));
  });

  it('locked on return from the background (the sheet is open): same cover, and it goes away on unlock', async () => {
    updateSettings(db, { appLock: true });
    lockStore.dispatch({ type: 'start', settings: { appLock: false } }); // already open and unlocked
    const root = mount();
    await settle(50);
    // `start` ran at mount and locked; unlock it the way the seller did, then leave and come back.
    act(() => lockStore.dispatch({ type: 'unlocked' }));
    await settle(50);
    expect(StyleSheet.flatten(tree(root, 'lock-shield')[0].props.style).opacity).toBeUndefined();
    sendAppState('background');
    await settle(10);
    sendAppState('active');
    await settle(10);
    expect(lockStore.get().locked).toBe(true);
    expect(StyleSheet.flatten(tree(root, 'lock-shield')[0].props.style).opacity).toBe(0);
    expect(tree(root, 'lock-cover')).toHaveLength(1);
    act(() => lockStore.dispatch({ type: 'unlocked' }));
    await settle(10);
    expect(StyleSheet.flatten(tree(root, 'lock-shield')[0].props.style).opacity).toBeUndefined();
    expect(tree(root, 'lock-cover')).toHaveLength(0);
  });
});

describe('B-44 the biometric prompt comes up by itself', () => {
  it('opens when the lock screen appears, without a tap on Unlock', async () => {
    const root = mount();
    await settle(50); // the phone answers what it can do
    await settle(PROMPT_DELAY - 100);
    expect(mockAuth.authenticateAsync).not.toHaveBeenCalled();
    await settle(200);
    expect(mockAuth.authenticateAsync).toHaveBeenCalledTimes(1);
    expect(text(root)).toContain(t('ui:lock.title'));
  });

  it('a cancel leaves the lock screen (Unlock to retry) and does not ask again in a loop', async () => {
    mount();
    await settle(50);
    await settle(WAIT);
    await settle(5000);
    expect(mockAuth.authenticateAsync).toHaveBeenCalledTimes(1);
    expect(lockStore.get().locked).toBe(true);
  });

  it('asks again each time the app comes back to the front while still locked', async () => {
    mount();
    await settle(50);
    await settle(WAIT);
    expect(mockAuth.authenticateAsync).toHaveBeenCalledTimes(1);
    sendAppState('background');
    await settle(100);
    expect(mockAuth.authenticateAsync).toHaveBeenCalledTimes(1);
    sendAppState('active');
    await settle(WAIT);
    expect(mockAuth.authenticateAsync).toHaveBeenCalledTimes(2);
  });

  it('a prompt the system dropped without answering does not block the next one', async () => {
    mockAuth.authenticateAsync.mockImplementationOnce(() => new Promise(() => {})); // never settles (A006 B-53)
    mount();
    await settle(50);
    await settle(WAIT);
    expect(mockAuth.authenticateAsync).toHaveBeenCalledTimes(1);
    sendAppState('background');
    await settle(50);
    sendAppState('active');
    await settle(WAIT);
    expect(mockAuth.authenticateAsync).toHaveBeenCalledTimes(2);
  });

  it('a right scan unlocks and nothing is asked afterwards', async () => {
    mockAuth.authenticateAsync.mockResolvedValue({ success: true });
    const root = mount();
    await settle(50);
    await settle(WAIT + 100);
    expect(lockStore.get().locked).toBe(false);
    await settle(3000);
    expect(mockAuth.authenticateAsync).toHaveBeenCalledTimes(1);
    expect(text(root)).not.toContain(t('ui:lock.title'));
  });

  it('a phone that uses the app PIN waits for the button (no prompt, no PIN pad by itself)', async () => {
    mockAuth.level = 1; // SECRET: no biometrics
    mockAuth.types = [];
    updateSettings(db, { appPinHash: 'p1:1:00:00' });
    const root = mount();
    await settle(50);
    await settle(WAIT + 400);
    expect(mockAuth.authenticateAsync).not.toHaveBeenCalled();
    expect(text(root)).toContain(t('ui:lock.title'));
  });
});
