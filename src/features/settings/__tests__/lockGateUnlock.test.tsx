/**
 * B-110: the PIN unlock on iOS left an empty white screen (nothing in the accessibility tree) for 45 s+. The lock screen
 * and the PIN sheet are two modals; the right PIN used to close both in one commit, and iOS can't dismiss two view
 * controllers at once. The flow now: PIN right → the sheet closes → (iOS) a beat → the lock screen closes. This renders
 * the real LockGate and logs when each modal opens / closes.
 */
import { act } from 'react';

import { testRng } from '@/backup/testing/fakes';
import { cleanup, db, input, press, render, resetDb, text, type } from '@/features/shops/testing/screenHarness';
import { t } from '@/i18n';
import { updateSettings } from '@/db/repos/settings';
import { createShop } from '@/db/repos/shops';
import { setAppPin } from '@/lock/actions';
import { lockStore } from '@/lock/controller';
import { IOS_MODAL_SETTLE_MS } from '@/lock/settle';

jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: async () => 1,
  supportedAuthenticationTypesAsync: async () => [],
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 },
  authenticateAsync: jest.fn(),
  cancelAuthenticate: jest.fn(async () => {}),
}));

type Ev = { at: number; what: string };
const modalLog: Ev[] = [];
// Every Modal logs its opening and closing; the PIN sheet is the transparent one.
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const React = jest.requireActual('react') as typeof import('react');
  function Modal({ visible, transparent, children }: { visible?: boolean; transparent?: boolean; children?: React.ReactNode }) {
    const who = transparent ? 'sheet' : 'lock';
    React.useEffect(() => {
      if (!visible) return;
      modalLog.push({ at: Date.now(), what: `${who}:open` });
      return () => void modalLog.push({ at: Date.now(), what: `${who}:close` });
    }, [visible, who]);
    return visible ? children : null;
  }
  return { __esModule: true, default: Modal };
});

/* eslint-disable import/first */
import { LockGate } from '../screens/LockGate';
import { Text } from 'react-native';
/* eslint-enable import/first */

const PIN = '2580';

/** Time forward in small steps, each in its own act(): one big act would batch the sheet's and the lock screen's closing into a single commit. */
async function settle(ms = 0) {
  for (let left = ms; ; left -= 25) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(Math.min(25, Math.max(left, 0)));
    });
    if (left <= 25) break;
  }
}

/** Pressables labelled `label`, all of them (the lock screen's and the sheet's both say "Unlock"). */
function pressables(root: ReturnType<typeof render>, label: string) {
  const own = (n: { children: unknown[] }): string => n.children.map((c) => (typeof c === 'string' ? c : own(c as { children: unknown[] }))).join('');
  return root.container.queryAll((n) => (typeof n.props.onClick === 'function' || typeof n.props.onPress === 'function') && own(n) === label, {
    matchDeepestOnly: true,
  });
}

describe('B-110 App lock: PIN unlock', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    modalLog.length = 0;
    resetDb();
    // Past onboarding (the lock screen only shows then), one shop, App lock on with an app PIN.
    updateSettings(db, { onboarded: true });
    createShop(db, { name: 'Mine', trackFrom: '2026-01-01' });
    await setAppPin(db, PIN, PIN, testRng, { enableLock: true });
    lockStore.dispatch({ type: 'disabled' });
  });
  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  it('right PIN: the PIN sheet closes first, the lock screen a beat later; the app is behind, readable', async () => {
    const root = render(
      <LockGate>
        <Text>OVERVIEW SCREEN</Text>
      </LockGate>,
    );
    await settle(50);
    // Locked at start: the lock screen is up and covers the app.
    expect(lockStore.get().locked).toBe(true);
    expect(text(root)).toContain(t('ui:lock.title'));
    press(pressables(root, t('ui:lock.unlock'))[0]);
    await settle(50);
    // This phone uses the app PIN: the pad opens as a sheet over the lock screen.
    type(input(root, t('system:s24.pin')), PIN);
    const unlockButtons = pressables(root, t('system:lock.unlock'));
    expect(unlockButtons.length).toBeGreaterThan(0);
    modalLog.length = 0;
    press(unlockButtons[unlockButtons.length - 1]);
    await settle(3000); // the PIN check, then the beat

    expect(lockStore.get().locked).toBe(false);
    const sheetClose = modalLog.find((e) => e.what === 'sheet:close');
    const lockClose = modalLog.find((e) => e.what === 'lock:close');
    expect(sheetClose).toBeDefined();
    expect(lockClose).toBeDefined();
    // Never together: the sheet is gone a full beat before the lock screen goes (iOS can't dismiss both at once).
    expect(lockClose!.at - sheetClose!.at).toBeGreaterThanOrEqual(IOS_MODAL_SETTLE_MS - 50); // the clock here moves in 25 ms steps
    expect(modalLog.indexOf(sheetClose!)).toBeLessThan(modalLog.indexOf(lockClose!));
    // Nothing is left on screen but the app.
    expect(text(root)).toContain('OVERVIEW SCREEN');
    expect(text(root)).not.toContain(t('ui:lock.title'));
  });

  it('wrong PIN: nothing closes, the app stays locked', async () => {
    const root = render(
      <LockGate>
        <Text>OVERVIEW SCREEN</Text>
      </LockGate>,
    );
    await settle(50);
    press(pressables(root, t('ui:lock.unlock'))[0]);
    await settle(50);
    type(input(root, t('system:s24.pin')), '1111');
    modalLog.length = 0;
    const buttons = pressables(root, t('system:lock.unlock'));
    press(buttons[buttons.length - 1]);
    await settle(3000);
    expect(lockStore.get().locked).toBe(true);
    expect(modalLog.filter((e) => e.what.endsWith(':close'))).toEqual([]);
    expect(text(root)).toContain(t('system:lock.pinWrong'));
  });
});
