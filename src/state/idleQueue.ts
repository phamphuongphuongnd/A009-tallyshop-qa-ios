/**
 * Perf round 3b: one queue for work done ahead "while the user reads" (period views, Overview view-models). On the
 * A13 one year view is ~0.3–0.5 s of JS, so the queue
 *   - runs the most likely work first (`priority`, lower = sooner),
 *   - pauses on any touch on a screen (`notifyInteraction`, from ScreenFrame / the S-05 sheet) and resumes after
 *     QUIET_MS without one — a task already running cannot be cut, so tasks are kept to one view each,
 *   - never runs while the app is in the background,
 *   - drops an owner's old tasks when the owner re-queues (new shop / period / data),
 *   - B-35: holds everything until the app's first numbers are on screen (`releaseIdleQueue()`, Overview with its
 *     startup mark 'numbers'), so no work ahead competes with the cold start; HOLD_FALLBACK_MS after the first task
 *     is queued it starts anyway (a start on another screen).
 */
import { AppState, type AppStateStatus } from 'react-native';

export const QUIET_MS = 1000;
/** Breathing room between two tasks (a tap that arrives meanwhile is handled first). */
export const GAP_MS = 30;
export const HOLD_FALLBACK_MS = 8000;

export interface IdleTask {
  /** Who queued it; `replaceIdleTasks(owner, …)` drops the owner's previous tasks. */
  owner: string;
  priority: number;
  run: () => void;
  /** Not before this time (ms, Date.now()). */
  notBefore: number;
}

let queue: IdleTask[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let quietUntil = 0;
let active = true;
let held = true;
let holdTimer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;
const order = new WeakMap<IdleTask, number>();

AppState.addEventListener?.('change', (s: AppStateStatus) => {
  active = s === 'active';
  if (active) schedule(QUIET_MS);
  else stop();
});

function stop() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

function schedule(delay: number) {
  stop();
  if (queue.length === 0 || !active) return;
  if (held) {
    holdTimer ??= setTimeout(releaseIdleQueue, HOLD_FALLBACK_MS);
    return;
  }
  timer = setTimeout(tick, Math.max(0, delay));
}

function tick() {
  timer = undefined;
  if (!active) return;
  const now = Date.now();
  if (quietUntil > now) return schedule(quietUntil - now);
  const ready = queue.filter((t) => t.notBefore <= now);
  if (ready.length === 0) return schedule(Math.min(...queue.map((t) => t.notBefore)) - now);
  const next = ready.reduce((a, b) => (b.priority < a.priority || (b.priority === a.priority && order.get(b)! < order.get(a)!) ? b : a));
  queue = queue.filter((t) => t !== next);
  try {
    next.run();
  } finally {
    schedule(GAP_MS);
  }
}

/** Replace `owner`'s queued tasks with `tasks` (in order; same priority keeps this order). */
export function replaceIdleTasks(owner: string, tasks: { priority: number; run: () => void }[], delayMs = 0): void {
  const notBefore = Date.now() + delayMs;
  queue = queue.filter((t) => t.owner !== owner);
  for (const t of tasks) {
    const task: IdleTask = { owner, priority: t.priority, run: t.run, notBefore };
    order.set(task, seq++);
    queue.push(task);
  }
  schedule(Math.max(0, Math.min(...queue.map((t) => Math.max(t.notBefore, quietUntil))) - Date.now()));
}

/** The app's first numbers are on screen (cold start done): queued work may start. Idempotent. */
export function releaseIdleQueue(): void {
  if (holdTimer !== undefined) clearTimeout(holdTimer);
  holdTimer = undefined;
  if (!held) return;
  held = false;
  schedule(GAP_MS);
}

/** Drop `owner`'s queued tasks (screen gone). */
export function cancelIdleTasks(owner: string): void {
  queue = queue.filter((t) => t.owner !== owner);
  if (queue.length === 0) stop();
}

/** A touch / scroll on screen: pause the queue until QUIET_MS without one. */
export function notifyInteraction(): void {
  quietUntil = Date.now() + QUIET_MS;
  if (queue.length > 0) schedule(QUIET_MS);
}

/** Tests only. */
export function idleQueueState() {
  return { length: queue.length, owners: queue.map((t) => t.owner), active, held, scheduled: timer !== undefined };
}

/** Tests only. */
export function resetIdleQueue(o: { held?: boolean } = {}) {
  stop();
  if (holdTimer !== undefined) clearTimeout(holdTimer);
  holdTimer = undefined;
  queue = [];
  quietUntil = 0;
  active = true;
  held = o.held ?? false;
}
