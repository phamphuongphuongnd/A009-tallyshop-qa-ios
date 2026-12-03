import { getSettings, updateSettings } from '@/db/repos/settings';
import { makeTestDb } from '@/db/testing/testDb';

import { testRng } from '@/backup/testing/fakes';

import { disableAppLock, enableAppLock, setAppPin, setLockAfter } from '../actions';
import { verifyPin, type AuthCapability, type BiometricKind } from '../lock';
import { lockAfterLabel, lockRowSubtitle, lockSwitchLabel, unlockHint } from '../text';

const BIO: AuthCapability = { biometric: 'fingerprint', deviceSecure: true };
const NO_BIO: AuthCapability = { biometric: null, deviceSecure: true };

describe('S-24 App lock settings', () => {
  it('turns on with biometrics; without them asks for a PIN first, then the PIN turns it on', async () => {
    const db = makeTestDb();
    expect(getSettings(db).appLock).toBe(false); // off by default
    expect(enableAppLock(db, BIO)).toBe('ok');
    expect(getSettings(db).appLock).toBe(true);

    const db2 = makeTestDb();
    expect(enableAppLock(db2, NO_BIO)).toBe('needs_pin');
    expect(getSettings(db2).appLock).toBe(false);
    expect(await setAppPin(db2, '12', '12', testRng, { enableLock: true })).toBe('format');
    expect(await setAppPin(db2, '1234', '1243', testRng, { enableLock: true })).toBe('mismatch');
    expect(getSettings(db2).appLock).toBe(false);
    expect(await setAppPin(db2, '123456', '123456', testRng, { enableLock: true })).toBeNull();
    const s = getSettings(db2);
    expect(s.appLock).toBe(true);
    expect(s.appPinHash).not.toContain('123456');
    expect(await verifyPin('123456', s.appPinHash)).toBe(true);
  });

  it('turning off with the app PIN asks for it; a wrong one keeps the lock; off forgets the PIN', async () => {
    const db = makeTestDb();
    await setAppPin(db, '2468', '2468', testRng, { enableLock: true });
    expect(await disableAppLock(db, NO_BIO)).toBe('needs_pin');
    expect(await disableAppLock(db, NO_BIO, '1111')).toBe('wrong_pin');
    expect(getSettings(db).appLock).toBe(true);
    expect(await disableAppLock(db, NO_BIO, '2468')).toBe('ok');
    expect(getSettings(db)).toMatchObject({ appLock: false, appPinHash: null });

    updateSettings(db, { appLock: true });
    expect(await disableAppLock(db, BIO)).toBe('ok'); // biometric phone: no PIN to ask
  });

  it('Lock after + wording', () => {
    const db = makeTestDb();
    setLockAfter(db, '5min');
    expect(getSettings(db).lockAfter).toBe('5min');
    expect(lockAfterLabel('immediately')).toBe('Immediately');
    expect(lockAfterLabel('1min')).toBe('1 min');
    expect(lockRowSubtitle({ appLock: false, lockAfter: '1min' })).toBe('Off');
    expect(lockRowSubtitle({ appLock: true, lockAfter: '1min' })).toBe('On · 1 min');
    expect(lockSwitchLabel(NO_BIO, 'android')).toBe('Require app PIN to open');
    expect(lockSwitchLabel(NO_BIO, 'ios')).toBe('Require app PIN to open');
    expect(unlockHint(NO_BIO)).toBe('Enter your app PIN to see your numbers.');
  });

  it('B-16: the switch and hint name the platform biometric (no "Face ID" on Android)', () => {
    const cap = (biometric: BiometricKind | null) => ({ biometric, deviceSecure: true });
    // Galaxy A13: fingerprint only.
    expect(lockSwitchLabel(cap('fingerprint'), 'android')).toBe('Require fingerprint to open');
    expect(lockSwitchLabel(cap('face'), 'android')).toBe('Require face unlock to open');
    expect(lockSwitchLabel(cap('iris'), 'android')).toBe('Require iris unlock to open');
    expect(lockSwitchLabel(cap('faceOrFingerprint'), 'android')).toBe('Require fingerprint or face unlock to open');
    expect(lockSwitchLabel(cap('biometric'), 'android')).toBe('Require biometric unlock to open');
    expect(lockSwitchLabel(null, 'android')).toBe('Require biometric unlock to open');
    expect(lockSwitchLabel(cap('face'), 'ios')).toBe('Require Face ID to open');
    expect(lockSwitchLabel(cap('fingerprint'), 'ios')).toBe('Require Touch ID to open');
    expect(lockSwitchLabel(null, 'ios')).toBe('Require Face ID or Touch ID to open');
    for (const k of ['face', 'fingerprint', 'iris', 'faceOrFingerprint', 'biometric', null] as const) {
      expect(lockSwitchLabel(cap(k), 'android')).not.toMatch(/Face ID|Touch ID/);
      if (k) expect(unlockHint(cap(k), 'android')).not.toMatch(/Face ID|Touch ID/);
    }
    expect(unlockHint(cap('face'), 'ios')).toBe('Use Face ID to see your numbers.');
    expect(unlockHint(cap('fingerprint'), 'ios')).toBe('Use Touch ID to see your numbers.');
    expect(unlockHint(cap('fingerprint'), 'android')).toBe('Use your fingerprint to see your numbers.');
    expect(unlockHint(cap('face'), 'android')).toBe('Use face unlock to see your numbers.');
    expect(unlockHint(cap('faceOrFingerprint'), 'android')).toBe('Use your face or fingerprint to see your numbers.');
  });
});
