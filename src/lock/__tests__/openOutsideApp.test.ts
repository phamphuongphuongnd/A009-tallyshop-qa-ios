/**
 * B-46: opening a link / the phone's Settings page (Linking.openURL / openSettings resolve BEFORE the app reaches the
 * background) must not lock the app on the way back, also at "Lock after: Immediately". The system permission dialog
 * (notifications) is held with withLockSuspended — see lockFixes.test.ts for the share-sheet / picker ones.
 */
import { createLockStore, withLockSuspended, type LockStore } from '../controller';
import { LEAVE_GRACE_MS, openOutsideApp, type AppStatePort } from '../external';
import type { LockState } from '../lock';

const now0 = { appLock: true, lockAfter: 'immediately' as const };

/** A fake AppState: `emit` is what the phone says; listeners are called in the order they subscribed. */
function fakeAppState() {
  let state = 'active';
  const listeners = new Set<(s: string) => void>();
  const port: AppStatePort = {
    current: () => state,
    subscribe(cb) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
  };
  return {
    port,
    emit(s: string) {
      state = s;
      [...listeners].forEach((l) => l(s));
    },
    count: () => listeners.size,
  };
}

/** What the root layout's gate does with AppState (src/lock/index.ts useAppLockGate), on the same fake. */
function attachGate(store: LockStore, port: AppStatePort) {
  let t = 1_000_000;
  return port.subscribe((s) => {
    t += 1_000;
    if (s === 'background') store.dispatch({ type: 'background', now: t, mono: t });
    else if (s === 'active') store.dispatch({ type: 'foreground', now: t, mono: t, settings: now0 });
  });
}

const unlockedStore = () => {
  const store = createLockStore();
  store.dispatch({ type: 'start', settings: { appLock: false } });
  return store;
};
const locked = (s: LockStore) => (s.get() as LockState).locked;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('B-46 openOutsideApp (link, Settings page)', () => {
  it('holds the lock off while the app is away and lets go when it is back — no lock at "Immediately"', async () => {
    const store = unlockedStore();
    const app = fakeAppState();
    attachGate(store, app.port);
    const open = jest.fn(async () => 'opened');

    await expect(openOutsideApp(open, { store, appState: app.port })).resolves.toBe('opened');
    expect(store.get().suspended).toBe(1); // resolved, but the app has not left yet
    app.emit('background');
    expect(store.get().suspended).toBe(1);
    app.emit('active');

    expect(store.get().suspended).toBe(0);
    expect(locked(store)).toBe(false);
    expect(store.get().backgroundedAt).toBeNull();
    expect(app.count()).toBe(1); // only the gate: ours unsubscribed
  });

  it('same when our listener runs before the gate sees the return', async () => {
    const store = unlockedStore();
    const app = fakeAppState();
    await openOutsideApp(async () => {}, { store, appState: app.port });
    attachGate(store, app.port); // subscribed after → called after ours
    app.emit('background');
    app.emit('active');
    expect(locked(store)).toBe(false);
    expect(store.get().suspended).toBe(0);
  });

  it('the app leaves BEFORE open() resolves (slow call) — still no lock', async () => {
    const store = unlockedStore();
    const app = fakeAppState();
    attachGate(store, app.port);
    let done!: () => void;
    const p = openOutsideApp(() => new Promise<void>((r) => (done = r)), { store, appState: app.port });
    app.emit('background');
    done();
    await p;
    expect(store.get().suspended).toBe(1);
    app.emit('active');
    expect(store.get().suspended).toBe(0);
    expect(locked(store)).toBe(false);
  });

  it('a real trip to the home screen right after still locks at "Immediately"', async () => {
    const store = unlockedStore();
    const app = fakeAppState();
    attachGate(store, app.port);
    await openOutsideApp(async () => {}, { store, appState: app.port });
    app.emit('background');
    app.emit('active');
    expect(locked(store)).toBe(false);
    app.emit('background');
    app.emit('active');
    expect(locked(store)).toBe(true);
  });

  it('the app never leaves (nothing handles the link): the lock is held only for the grace time', async () => {
    const store = unlockedStore();
    const app = fakeAppState();
    attachGate(store, app.port);
    await openOutsideApp(async () => {}, { store, appState: app.port });
    expect(store.get().suspended).toBe(1);
    jest.advanceTimersByTime(LEAVE_GRACE_MS - 1);
    expect(store.get().suspended).toBe(1);
    jest.advanceTimersByTime(2);
    expect(store.get().suspended).toBe(0);
    expect(app.count()).toBe(1);
    // After the grace time a real trip locks again.
    app.emit('background');
    app.emit('active');
    expect(locked(store)).toBe(true);
  });

  it('open() fails: nothing stays suspended and the error reaches the caller', async () => {
    const store = unlockedStore();
    const app = fakeAppState();
    await expect(openOutsideApp(() => Promise.reject(new Error('no browser')), { store, appState: app.port })).rejects.toThrow('no browser');
    expect(store.get().suspended).toBe(0);
    expect(app.count()).toBe(0);
  });

  it('two links in a row: each is released by its own return', async () => {
    const store = unlockedStore();
    const app = fakeAppState();
    attachGate(store, app.port);
    await openOutsideApp(async () => {}, { store, appState: app.port });
    app.emit('background');
    app.emit('active');
    await openOutsideApp(async () => {}, { store, appState: app.port });
    app.emit('background');
    app.emit('active');
    expect(store.get().suspended).toBe(0);
    expect(locked(store)).toBe(false);
  });
});

describe('B-46 system permission dialog (notifications)', () => {
  it('requestPermissionsAsync runs suspended: Android order dialog → resolve (before onResume) → foreground does not lock', async () => {
    const store = unlockedStore();
    const seen: number[] = [];
    await withLockSuspended(async () => {
      store.dispatch({ type: 'background', now: 10, mono: 10 }); // the dialog is its own activity
      seen.push(store.get().suspended);
    }, store);
    store.dispatch({ type: 'foreground', now: 3_000, mono: 3_000, settings: now0 });
    expect(seen).toEqual([1]);
    expect(store.get().suspended).toBe(0);
    expect(locked(store)).toBe(false);
  });
});
