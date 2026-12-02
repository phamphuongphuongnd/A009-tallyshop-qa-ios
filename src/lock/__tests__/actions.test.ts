import { getSettings, updateSettings } from '@/db/repos/settings';
import { makeTestDb } from '@/db/testing/testDb';

import { testRng } from '@/backup/testing/fakes';

import { disableAppLock, enableAppLock, setAppPin, setLockAfter } from '../actions';
import { verifyPin, type AuthCapability } from '../lock';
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
    expect(lockSwitchLabel(BIO)).toBe('Require Face ID / fingerprint to open');
    expect(lockSwitchLabel(NO_BIO)).toBe('Require app PIN to open');
    expect(unlockHint({ biometric: 'face', deviceSecure: true })).toBe('Use Face ID to see your numbers.');
    expect(unlockHint({ biometric: 'faceOrFingerprint', deviceSecure: true })).toBe('Use your face or fingerprint to see your numbers.');
    expect(unlockHint(NO_BIO)).toBe('Enter your app PIN to see your numbers.');
  });
});
