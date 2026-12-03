/**
 * Notification tap → screen, on every path (B-34): a tap that cold-starts the app, a tap while the app is in the
 * background, and a tap while it is open on any screen. Taps reach the app two ways, and either one can arrive alone, so
 * both are read and the same tap is handled once (key = notification id + time + action):
 * - the response listener (app running);
 * - the "last response" the module keeps (cold start, and re-read each time the app comes to the front in case the
 *   listener missed it).
 * Android's own group header (the system folding an app's notifications) only launches the app — no response, so the
 * app opens normally (coordinator decision: opening the app never jumps to a screen by itself). Each reminder kind has
 * its own notification group and one notification at a time (native.ts) so Android has nothing to fold.
 * The destination waits until the app can show it: navigator mounted, past onboarding, in front, and unlocked (App lock:
 * after the seller unlocks).
 */
import { routes } from '@/routes';

import { REMINDER_IDS, reminderTapTarget } from './reminders';

export interface TapResponse {
  /** Notification request identifier (our reminders: REMINDER_IDS). */
  id: string;
  /** When the notification was shown (ms). */
  date: number;
  action?: string;
  /** `content.data.url` */
  url?: unknown;
}

/** What the phone gives us (expo-notifications in native.ts; fakes in Jest). */
export interface TapSource {
  lastResponse(): TapResponse | null;
  onResponse(cb: (r: TapResponse) => void): () => void;
  /** The app came back to the front. */
  onActive(cb: () => void): () => void;
}

export interface TapDeps {
  /** The app can show a screen now (navigator, gate, in front, unlocked). Read at the moment of navigating. */
  ready(): boolean;
  navigate(target: string): void;
}

/** One of our reminders by its notification id (data missing, e.g. an old build's notification). */
export function reminderTargetOfId(id: string): string | null {
  if (id === REMINDER_IDS.backup) return routes.backup() as string;
  if (id === REMINDER_IDS.weeklyAds) return routes.adSpendNew() as string;
  return null;
}

/** The screen a tap opens: its data url when it is ours, else the reminder its id names, else none. */
export function tapTarget(r: TapResponse): string | null {
  return reminderTapTarget(r.url) ?? reminderTargetOfId(r.id);
}

export interface TapRouting {
  /** Navigate to the waiting destination if the app can show it now (call when `ready` may have changed). */
  flush(): void;
  stop(): void;
  /** Tests. */
  pending(): string | null;
}

export function startTapRouting(source: TapSource, deps: TapDeps): TapRouting {
  const seen = new Set<string>();
  let pending: string | null = null;
  let stopped = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!stopped) fn();
    }, ms);
    timers.add(id);
  };

  const flush = () => {
    if (stopped || !pending || !deps.ready()) return;
    const to = pending;
    pending = null;
    deps.navigate(to);
  };

  const handle = (r: TapResponse | null) => {
    if (!r || stopped) return;
    const key = `${r.id}|${r.date}|${r.action ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    const to = tapTarget(r);
    if (!to) return;
    pending = to;
    // After the lock has seen the same "app is back" (a tap arrives before the app is in front on Android).
    later(flush, 0);
  };

  const onFront = () => {
    handle(source.lastResponse());
    later(flush, 0);
  };

  const unResponse = source.onResponse(handle);
  const unActive = source.onActive(onFront);
  // Cold start: after this commit's other effects (the lock store starts locked when App lock is on).
  later(onFront, 0);

  return {
    flush,
    stop() {
      stopped = true;
      timers.forEach(clearTimeout);
      timers.clear();
      unResponse();
      unActive();
    },
    pending: () => pending,
  };
}
