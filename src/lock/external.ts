/**
 * B-46: leaving the app on purpose — a link in the browser, the phone's Settings page — must not lock it on the way back,
 * also at "Lock after: Immediately".
 *
 * `withLockSuspended` is not enough here: `Linking.openURL` / `openSettings` resolve as soon as the other screen is
 * STARTED, before this app reaches the background (a share sheet or picker resolves when it is closed). So the lock stays
 * suspended until the app has gone away and come back to the front, or — if it never leaves (no app to handle the link, the
 * phone was slow, the user stayed) — until a short grace time is over.
 */
import { AppState } from 'react-native';

import { lockStore, type LockStore } from './controller';

/** How long to wait for the app to leave after the other screen was started. */
export const LEAVE_GRACE_MS = 4000;

export interface AppStatePort {
  current(): string;
  subscribe(cb: (state: string) => void): () => void;
}

const phoneAppState: AppStatePort = {
  current: () => AppState.currentState ?? 'active',
  subscribe(cb) {
    const sub = AppState.addEventListener('change', cb);
    return () => sub.remove();
  },
};

export interface LeaveOptions {
  store?: LockStore;
  appState?: AppStatePort;
  graceMs?: number;
}

/**
 * Run `open` (starts a screen of another app) with App lock held off until the app is back in front. Resolves with
 * `open`'s result right away (it does not wait for the user to return); rejects with `open`'s error after letting go.
 */
export async function openOutsideApp<T>(open: () => Promise<T>, opts: LeaveOptions = {}): Promise<T> {
  const store = opts.store ?? lockStore;
  const appState = opts.appState ?? phoneAppState;
  const graceMs = opts.graceMs ?? LEAVE_GRACE_MS;

  store.dispatch({ type: 'suspend' });
  let released = false;
  let away = appState.current() !== 'active';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: () => void = () => {};
  const release = () => {
    if (released) return;
    released = true;
    unsubscribe();
    if (timer) clearTimeout(timer);
    store.dispatch({ type: 'resume' });
  };
  unsubscribe = appState.subscribe((s) => {
    if (s !== 'active') {
      away = true;
      if (timer) clearTimeout(timer);
      timer = undefined;
    } else if (away) {
      release();
    }
  });
  try {
    const result = await open();
    if (!released && !away) {
      timer = setTimeout(release, graceMs);
      (timer as { unref?: () => void }).unref?.(); // Node (Jest) only: a pending grace timer must not keep a test worker alive
    }
    return result;
  } catch (e) {
    release();
    throw e;
  }
}
