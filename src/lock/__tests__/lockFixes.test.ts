/**
 * Step 5 (A13, c294081) regression tests for the App lock bugs: B-42 (phone clock moved back), B-41 (share sheet / picker
 * must never lock, also at "Immediately"). The component-level ones (B-43 cover, B-44 auto prompt) are in
 * src/features/settings/__tests__/lockGateCover.test.tsx.
 */
import { shareLocalFile, type SharePorts } from '@/files/shareFile';
import { chooseCsvFile, type CsvFileSource } from '@/features/import/csvFiles';

import { createLockStore, lockStore, withLockSuspended } from '../controller';
import { INITIAL_LOCK, awayMs, lockReducer, type LockEvent, type LockState } from '../lock';

const run = (events: LockEvent[], from: LockState = { ...INITIAL_LOCK }) => events.reduce(lockReducer, from);
const unlocked = (): LockState => run([{ type: 'start', settings: { appLock: false } }]);
const oneMin = { appLock: true, lockAfter: '1min' as const };
const now0 = { appLock: true, lockAfter: 'immediately' as const };
const DAY = 86_400_000;
const T = Date.UTC(2026, 11, 4, 9, 0, 0);

describe('B-42 phone clock moved back while away', () => {
  it('A13 scenario: 1 min, left the app, clock set back a day, 75 s really passed → locked', () => {
    // Background was seen before the clock was moved; the phone's clock then reads one day earlier, the monotonic clock ran 75 s.
    const s = run([
      { type: 'background', now: T, mono: 1_000_000 },
      { type: 'foreground', now: T - DAY + 75_000, mono: 1_075_000, settings: oneMin },
    ]);
    expect(s.locked).toBe(true);
  });

  it('the background event handled AFTER the clock was moved (adb sets the time right after HOME) → still locked', () => {
    const s = run([
      { type: 'background', now: T - DAY + 200, mono: 1_000_200 },
      { type: 'foreground', now: T - DAY + 75_200, mono: 1_075_200, settings: oneMin },
    ]);
    expect(s.locked).toBe(true);
  });

  it('a monotonic clock that went backwards (counter reset) counts as "long enough", even if the wall clock looks short', () => {
    expect(awayMs({ wall: 0, mono: 900_000 }, { wall: 10_000, mono: 5_000 })).toBe(Infinity);
    const s = run([
      { type: 'background', now: T, mono: 900_000 },
      { type: 'foreground', now: T + 10_000, mono: 5_000, settings: oneMin },
    ]);
    expect(s.locked).toBe(true);
  });

  it('any backwards wall clock locks, whatever "Lock after" is (safe side)', () => {
    const s = run([
      { type: 'background', now: T, mono: 1_000_000 },
      { type: 'foreground', now: T - 5_000, mono: 1_001_000, settings: { appLock: true, lockAfter: '5min' } },
    ]);
    expect(s.locked).toBe(true);
  });

  it('normal short trips still do not lock (1 min, 30 s away)', () => {
    const s = run([
      { type: 'background', now: T, mono: 1_000_000 },
      { type: 'foreground', now: T + 30_000, mono: 1_030_000, settings: oneMin },
    ]);
    expect(s.locked).toBe(false);
  });
});

describe('B-41 share sheet / picker never lock — also at "Immediately"', () => {
  it('Android order: suspend → background (ignored) → resume (promise resolves in onActivityResult, BEFORE onResume) → foreground', () => {
    const s = run([
      { type: 'suspend' },
      { type: 'background', now: T, mono: 1_000_000 },
      { type: 'resume' },
      { type: 'foreground', now: T + 4_000, mono: 1_004_000, settings: now0 },
    ], unlocked());
    expect(s.locked).toBe(false);
    expect(s.backgroundedAt).toBeNull();
    // …and a real trip to the home screen right after still locks.
    const again = run([
      { type: 'background', now: T + 10_000, mono: 1_010_000 },
      { type: 'foreground', now: T + 11_000, mono: 1_011_000, settings: now0 },
    ], s);
    expect(again.locked).toBe(true);
  });

  it('picker order: foreground arrives while still suspended → no lock', () => {
    const s = run([
      { type: 'suspend' },
      { type: 'background', now: T, mono: 1 },
      { type: 'foreground', now: T + 3_000, mono: 3_001, settings: now0 },
      { type: 'resume' },
    ], unlocked());
    expect(s.locked).toBe(false);
    expect(s.suspended).toBe(0);
  });

  const sharePorts = (seen: number[], store: typeof lockStore): SharePorts => ({
    isIos: false,
    available: async () => true,
    expoShare: async () => void seen.push(store.get().suspended),
    settle: async () => {},
  });

  it('shareLocalFile (Reports export, backup) holds the lock off while the share sheet is open and releases it after', async () => {
    const seen: number[] = [];
    await expect(shareLocalFile(sharePorts(seen, lockStore), 'file:///a.csv', { mimeType: 'text/csv', dialogTitle: 'x' })).resolves.toBe(true);
    expect(seen).toEqual([1]);
    expect(lockStore.get().suspended).toBe(0);
  });

  it('shareLocalFile releases the lock when the share sheet fails', async () => {
    const ports: SharePorts = { ...sharePorts([], lockStore), expoShare: async () => Promise.reject(new Error('no app')) };
    await expect(shareLocalFile(ports, 'file:///a.csv', { mimeType: 'text/csv', dialogTitle: 'x' })).rejects.toThrow('no app');
    expect(lockStore.get().suspended).toBe(0);
  });

  it('the iOS share sheet is held too', async () => {
    const seen: number[] = [];
    const ports: SharePorts = {
      isIos: true,
      iosShare: async () => void seen.push(lockStore.get().suspended),
      available: async () => true,
      expoShare: async () => {},
      settle: async () => {},
    };
    await shareLocalFile(ports, 'file:///a.csv', { mimeType: 'text/csv', dialogTitle: 'x' });
    expect(seen).toEqual([1]);
    expect(lockStore.get().suspended).toBe(0);
  });

  it('the CSV file picker (Orders → Import) is held while it is open', async () => {
    const seen: number[] = [];
    const source: CsvFileSource = {
      pick: async () => {
        seen.push(lockStore.get().suspended);
        return null;
      },
      readText: async () => '',
    };
    await expect(chooseCsvFile(source, 'orders')).resolves.toEqual({ status: 'cancelled' });
    expect(seen).toEqual([1]);
    expect(lockStore.get().suspended).toBe(0);
  });

  it('withLockSuspended nests (backup code wraps a share that suspends again)', async () => {
    const store = createLockStore();
    await withLockSuspended(async () => {
      await withLockSuspended(async () => {
        expect(store.get().suspended).toBe(2);
      }, store);
      expect(store.get().suspended).toBe(1);
    }, store);
    expect(store.get().suspended).toBe(0);
  });
});
