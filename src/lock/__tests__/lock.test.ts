import {
  INITIAL_LOCK,
  awayMs,
  canEnableLock,
  hashPin,
  privacyCoverVisible,
  unlockMethod,
  lockReducer,
  pinWaitMs,
  shouldLockOnReturn,
  validateNewPin,
  verifyPin,
  type LockState,
} from '../lock';
import { createLockStore, unlockSeller, unlockWithPin, withLockSuspended } from '../controller';
import type { AuthAdapter } from '../native';
import { pbkdf2Sync } from 'crypto';

import { installPbkdf2, makePbkdf2, resetPbkdf2, type NativePbkdf2 } from '@/backup/kdf';


const SALT = new Uint8Array(16).fill(3);
const on = { appLock: true, lockAfter: '1min' as const };

describe('lock timing', () => {
  it('locks only when on and away at least "Lock after"', () => {
    expect(shouldLockOnReturn(on, 0, 59_999)).toBe(false);
    expect(shouldLockOnReturn(on, 0, 60_000)).toBe(true);
    expect(shouldLockOnReturn({ ...on, lockAfter: 'immediately' }, 1000, 1000)).toBe(true);
    expect(shouldLockOnReturn({ ...on, lockAfter: '5min' }, 0, 299_000)).toBe(false);
    expect(shouldLockOnReturn({ ...on, appLock: false }, 0, 10_000_000)).toBe(false);
    expect(shouldLockOnReturn(on, null, 10_000_000)).toBe(false);
  });
});

describe('unlock method', () => {
  it('product.md S-24: biometrics → the system prompt; no biometrics → the app PIN (even with a phone passcode)', () => {
    expect(unlockMethod({ biometric: 'face', deviceSecure: true }, { appPinHash: null })).toBe('system');
    expect(unlockMethod({ biometric: null, deviceSecure: true }, { appPinHash: null })).toBe('needs_pin');
    expect(unlockMethod({ biometric: null, deviceSecure: true }, { appPinHash: 'x' })).toBe('pin');
    expect(unlockMethod({ biometric: null, deviceSecure: false }, { appPinHash: 'x' })).toBe('pin');
    expect(canEnableLock({ biometric: null, deviceSecure: false }, { appPinHash: null })).toBe(false);
    expect(canEnableLock({ biometric: 'fingerprint', deviceSecure: true }, { appPinHash: null })).toBe(true);
  });

  it('hides the app in the app switcher only while the lock is on and the app is not in front', () => {
    expect(privacyCoverVisible(true, 'inactive')).toBe(true);
    expect(privacyCoverVisible(true, 'background')).toBe(true);
    expect(privacyCoverVisible(true, 'active')).toBe(false);
    expect(privacyCoverVisible(false, 'background')).toBe(false);
  });
});

describe('app PIN', () => {
  it('validates 4–6 digits typed twice', () => {
    expect(validateNewPin('123', '123')).toBe('format');
    expect(validateNewPin('1234567', '1234567')).toBe('format');
    expect(validateNewPin('12a4', '12a4')).toBe('format');
    expect(validateNewPin('1234', '1235')).toBe('mismatch');
    expect(validateNewPin('123456', '123456')).toBeNull();
  });

  it('stores a salted hash, never the PIN, and verifies', async () => {
    const stored = await hashPin('2468', SALT, 1000);
    expect(stored).toMatch(/^p1:1000:[0-9a-f]{32}:[0-9a-f]{64}$/);
    expect(stored).not.toContain('2468');
    expect(await verifyPin('2468', stored)).toBe(true);
    expect(await verifyPin('2469', stored)).toBe(false);
    expect(await verifyPin('2468', null)).toBe(false);
    expect(await verifyPin('2468', 'garbage')).toBe(false);
    expect(await verifyPin('2468', 'p1:1000:zz:zz')).toBe(false);
    expect(await hashPin('2468', new Uint8Array(16).fill(4), 1000)).not.toBe(stored);
  });

  describe('B-105 PIN hash async (native or JS), same "p1:" format', () => {
    // Made by the old synchronous build (@noble pbkdf2, 20 000 rounds) — checked against Node / OpenSSL.
    const OLD = 'p1:20000:03030303030303030303030303030303:307543599dbbc52d9b748b954d2bb1f7c4f675d1e30fb6e32357736e3fb2de29';
    const nodeNative: NativePbkdf2 = {
      pbkdf2Sha256: async (p, s, c, len) => pbkdf2Sync(Buffer.from(p, 'hex'), Buffer.from(s, 'hex'), c, len, 'sha256').toString('hex'),
    };
    afterEach(() => resetPbkdf2());

    it('a PIN set by the old build still opens — with the JS PBKDF2 and with the native one', async () => {
      expect(await hashPin('2468', SALT)).toBe(OLD);
      expect(await verifyPin('2468', OLD)).toBe(true);
      installPbkdf2(makePbkdf2(nodeNative));
      expect(await verifyPin('2468', OLD)).toBe(true);
      expect(await verifyPin('2469', OLD)).toBe(false);
      expect(await hashPin('2468', SALT)).toBe(OLD);
    });

    it('never blocks: hashPin / verifyPin return promises', () => {
      expect(hashPin('2468', SALT, 10)).toBeInstanceOf(Promise);
      expect(verifyPin('2468', OLD)).toBeInstanceOf(Promise);
    });
  });

  it('waits after 5 wrong PINs, doubling up to 15 min', () => {
    expect(pinWaitMs(4)).toBe(0);
    expect(pinWaitMs(5)).toBe(30_000);
    expect(pinWaitMs(6)).toBe(60_000);
    expect(pinWaitMs(20)).toBe(15 * 60_000);
  });
});

describe('lock state machine', () => {
  const run = (events: Parameters<typeof lockReducer>[1][], from: LockState = INITIAL_LOCK) => events.reduce(lockReducer, from);

  it('locks at start when on; unlock clears', () => {
    expect(run([{ type: 'start', settings: { appLock: true } }]).locked).toBe(true);
    expect(run([{ type: 'start', settings: { appLock: false } }]).locked).toBe(false);
    expect(run([{ type: 'start', settings: { appLock: true } }, { type: 'unlocked' }]).locked).toBe(false);
  });

  it('locks on return after Lock after, not before', () => {
    const away = (ms: number) =>
      run([
        { type: 'background', now: 1000 },
        { type: 'foreground', now: 1000 + ms, settings: on },
      ]);
    expect(away(30_000).locked).toBe(false);
    expect(away(61_000).locked).toBe(true);
    expect(away(61_000).backgroundedAt).toBeNull();
  });

  it('moving the wall clock back while away still locks (monotonic clock / backwards clock)', () => {
    // Away 70 s by the monotonic clock, wall clock set back 30 s → wall says 40 s.
    const setBack = run([
      { type: 'background', now: 100_000, mono: 5_000 },
      { type: 'foreground', now: 140_000, mono: 75_000, settings: on },
    ]);
    expect(setBack.locked).toBe(true);
    expect(setBack.backgroundedMono).toBeNull();
    // Wall clock moved back past the moment we left: can't tell how long → lock.
    expect(run([{ type: 'background', now: 100_000, mono: 5_000 }, { type: 'foreground', now: 40_000, mono: 6_000, settings: on }]).locked).toBe(true);
    // Phone asleep (monotonic clock stopped) but 2 min passed on the wall clock → lock.
    expect(run([{ type: 'background', now: 0, mono: 5_000 }, { type: 'foreground', now: 120_000, mono: 5_100, settings: on }]).locked).toBe(true);
    // Short trip on both clocks → no lock.
    expect(run([{ type: 'background', now: 0, mono: 5_000 }, { type: 'foreground', now: 30_000, mono: 35_000, settings: on }]).locked).toBe(false);
  });

  it('awayMs takes the larger clock; a backwards wall clock is Infinity', () => {
    expect(awayMs({ wall: 0, mono: 0 }, { wall: 10, mono: 50 })).toBe(50);
    expect(awayMs({ wall: 0, mono: 0 }, { wall: 90, mono: 50 })).toBe(90);
    expect(awayMs({ wall: 0 }, { wall: 90, mono: 50 })).toBe(90);
    expect(awayMs({ wall: 100, mono: 0 }, { wall: 99, mono: 1 })).toBe(Infinity);
    expect(shouldLockOnReturn(on, 0, 61_000)).toBe(true);
  });

  it('a system sheet we opened (share, picker) never locks', () => {
    const s = run([
      { type: 'suspend' },
      { type: 'background', now: 0 },
      { type: 'resume' },
      { type: 'foreground', now: 10 * 60_000, settings: { appLock: true, lockAfter: 'immediately' } },
    ]);
    expect(s.locked).toBe(false);
    expect(s.suspended).toBe(0);
  });

  it('keeps the first background time (a second event does not restart the clock)', () => {
    const s = run([
      { type: 'background', now: 0 },
      { type: 'background', now: 50_000 },
      { type: 'foreground', now: 61_000, settings: on },
    ]);
    expect(s.locked).toBe(true);
  });

  it('counts wrong PINs and resets on unlock / disable', () => {
    let s = run([
      { type: 'pin_failed', now: 0 },
      { type: 'pin_failed', now: 0 },
      { type: 'pin_failed', now: 0 },
      { type: 'pin_failed', now: 0 },
      { type: 'pin_failed', now: 100 },
    ]);
    expect(s.pinFailures).toBe(5);
    expect(s.pinBlockedUntil).toBe(30_100);
    s = lockReducer(s, { type: 'unlocked' });
    expect(s.pinFailures).toBe(0);
    expect(lockReducer({ ...s, locked: true }, { type: 'disabled' })).toEqual(INITIAL_LOCK);
  });
});

describe('lock controller', () => {
  const adapter = (over: Partial<AuthAdapter> = {}): AuthAdapter => ({
    capability: jest.fn(async () => ({ biometric: 'fingerprint' as const, deviceSecure: true })),
    authenticate: jest.fn(async () => 'success' as const),
    cancel: jest.fn(async () => {}),
    ...over,
  });

  it('unlocks with the system prompt and suspends locking while it is open', async () => {
    const store = createLockStore({ ...INITIAL_LOCK, locked: true });
    let suspendedDuring = -1;
    const a = adapter({
      authenticate: jest.fn(async () => {
        suspendedDuring = store.get().suspended;
        return 'success' as const;
      }),
    });
    await expect(unlockSeller(a, { appPinHash: null }, { prompt: 'p', cancel: 'c' }, store)).resolves.toBe('success');
    expect(a.cancel).toHaveBeenCalled();
    expect(suspendedDuring).toBe(1);
    expect(store.get()).toMatchObject({ locked: false, suspended: 0 });
  });

  it('stays locked on cancel; tells the screen to show the PIN pad / set a PIN', async () => {
    const store = createLockStore({ ...INITIAL_LOCK, locked: true });
    await expect(
      unlockSeller(adapter({ authenticate: jest.fn(async () => 'cancel' as const) }), { appPinHash: null }, { prompt: 'p', cancel: 'c' }, store),
    ).resolves.toBe('cancel');
    expect(store.get().locked).toBe(true);
    const noBio = adapter({ capability: jest.fn(async () => ({ biometric: null, deviceSecure: true })) });
    await expect(unlockSeller(noBio, { appPinHash: 'h' }, { prompt: 'p', cancel: 'c' }, store)).resolves.toBe('use_pin');
    expect(noBio.authenticate).not.toHaveBeenCalled();
    expect(store.get().locked).toBe(true);
  });

  it('biometrics removed after the lock was set (no PIN): the phone passcode prompt; no screen lock at all → unlocked', async () => {
    const store = createLockStore({ ...INITIAL_LOCK, locked: true });
    const passcode = adapter({ capability: jest.fn(async () => ({ biometric: null, deviceSecure: true })) });
    await expect(unlockSeller(passcode, { appPinHash: null }, { prompt: 'p', cancel: 'c' }, store)).resolves.toBe('success');
    expect(passcode.authenticate).toHaveBeenCalled();
    const bare = createLockStore({ ...INITIAL_LOCK, locked: true });
    const none = adapter({ capability: jest.fn(async () => ({ biometric: null, deviceSecure: false })) });
    await expect(unlockSeller(none, { appPinHash: null }, { prompt: 'p', cancel: 'c' }, bare)).resolves.toBe('no_method');
    expect(bare.get().locked).toBe(false);
  });

  it('PIN pad: right PIN unlocks, 5 wrong ones block', async () => {
    const store = createLockStore({ ...INITIAL_LOCK, locked: true });
    const s = { appPinHash: await hashPin('1357', SALT, 1000) };
    for (let i = 0; i < 4; i++) expect(await unlockWithPin('0000', s, 1000, store)).toBe('wrong');
    // The 5th wrong PIN starts the wait and says so at once (B-07).
    expect(await unlockWithPin('0000', s, 1000, store)).toBe('blocked');
    expect(store.get().pinBlockedUntil).toBe(31_000);
    expect(await unlockWithPin('1357', s, 2000, store)).toBe('blocked');
    expect(await unlockWithPin('1357', s, 31_001, store)).toBe('success');
    expect(store.get().locked).toBe(false);
  });

  it('B-110: a right PIN runs beforeUnlock first — still locked while it runs; a wrong PIN never runs it; a throw does not keep the lock', async () => {
    const store = createLockStore({ ...INITIAL_LOCK, locked: true });
    const s = { appPinHash: await hashPin('1357', SALT, 1000) };
    const seen: boolean[] = [];
    const before = jest.fn(async () => void seen.push(store.get().locked));
    expect(await unlockWithPin('0000', s, 1000, store, before)).toBe('wrong');
    expect(before).not.toHaveBeenCalled();
    expect(await unlockWithPin('1357', s, 1000, store, before)).toBe('success');
    expect(seen).toEqual([true]);
    expect(store.get().locked).toBe(false);
    const again = createLockStore({ ...INITIAL_LOCK, locked: true });
    expect(
      await unlockWithPin('1357', s, 1000, again, () => {
        throw new Error('sheet gone');
      }),
    ).toBe('success');
    expect(again.get().locked).toBe(false);
  });

  it('B-07: counts every wrong PIN once — 5 → 30 s, 6 → 60 s; the wait starts when the slow check ends', async () => {
    const store = createLockStore({ ...INITIAL_LOCK, locked: true });
    const s = { appPinHash: await hashPin('1357', SALT, 1000) };
    let t = 0;
    const clock = () => t;
    for (let i = 1; i <= 4; i++) {
      t = i * 1000;
      expect(await unlockWithPin('0000', s, clock, store)).toBe('wrong');
    }
    expect(store.get().pinFailures).toBe(4);
    t = 10_000;
    const fifth = unlockWithPin('0000', s, clock, store);
    // A second submit while the first is still being checked is ignored, not counted.
    expect(await unlockWithPin('0000', s, clock, store)).toBe('busy');
    t = 14_000; // the hash check took 4 s
    expect(await fifth).toBe('blocked');
    expect(store.get().pinFailures).toBe(5);
    expect(store.get().pinBlockedUntil).toBe(44_000); // full 30 s from when "wrong" was known
    t = 43_999;
    expect(await unlockWithPin('1357', s, clock, store)).toBe('blocked');
    expect(store.get().pinFailures).toBe(5); // blocked tries are not checked or counted
    t = 44_000;
    expect(await unlockWithPin('0000', s, clock, store)).toBe('blocked');
    expect(store.get().pinFailures).toBe(6);
    expect(store.get().pinBlockedUntil).toBe(104_000); // 60 s
  });

  it('withLockSuspended resumes even when the sheet throws', async () => {
    const store = createLockStore();
    await expect(withLockSuspended(async () => Promise.reject(new Error('x')), store)).rejects.toThrow('x');
    expect(store.get().suspended).toBe(0);
  });
});
