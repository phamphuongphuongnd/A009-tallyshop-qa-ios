/**
 * TEMPORARY (B-20, cold start on the A13): one logcat line per startup milestone, then a summary at the first frame.
 * Only timings — no data. Read with:  adb logcat -v epoch -s ReactNativeJS | grep "tallyshop-perf] startup"
 *
 * Milestones (ms since the JS bundle started; `epoch` lines up with `adb logcat -v epoch` and `am start -W`):
 *   entry     index.ts begins (prelude + polyfills done)
 *   registered expo-router/entry evaluated (app registered; native calls runApplication next)
 *   layout    first render of app/_layout.tsx
 *   commit    first commit of the root (empty DB gate) — the splash used to hide here
 *   dbSync    passive effects ran: SystemGates opened the database and ran the migrations (sync part)
 *   dbReady   ensureMigrated() resolved
 *   frame     root stack committed (header + skeleton) — splash hides now (layout effect, same JS task as the commit),
 *             Android reports `Displayed` after it
 *   layoutEvent the stack's onLayout reached JS — a big frame→layoutEvent gap = JS busy right after the first commit
 *   numbers   Overview's numbers mounted (OverviewBody, 2C) — also releases runAfterStartup work (afterStartup.ts)
 * `rn.*` in the summary: React Native's own startup marks (performance.rnStartupTiming), when the runtime has them.
 * TODO(B-20): set STARTUP_TRACE to false (or delete this file and its calls) once the numbers are in.
 * Kept in production builds: babel/stripConsole.js exempts this file.
 */
import { startupDone } from './afterStartup';

export const STARTUP_TRACE = true;

type Sink = (line: string) => void;
const defaultSink: Sink | null =
  typeof process !== 'undefined' && process.env?.JEST_WORKER_ID ? null : (line) => console.log(line);
let sink: Sink | null = defaultSink;

/** Tests capture the lines; null = silent. */
export function setStartupSink(s: Sink | null): void {
  sink = s;
}

const now = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
const g = globalThis as { __BUNDLE_START_TIME__?: number };
const origin = typeof g.__BUNDLE_START_TIME__ === 'number' ? g.__BUNDLE_START_TIME__ : now();

const marks = new Map<string, number>();
let last = origin;

/** A free `[tallyshop-perf] …` line through the same sink (profiler tool). */
export function perfLine(text: string): void {
  sink?.(`[tallyshop-perf] ${text}`);
}

/** Records `name` once (later calls with the same name are ignored) and logs it. */
export function markStartup(name: string): void {
  // B-35: the first numbers release the deferred startup work (src/services/afterStartup.ts) — also with the trace off.
  if (name === 'numbers') startupDone();
  if (!STARTUP_TRACE || marks.has(name)) return;
  const t = now();
  marks.set(name, t);
  sink?.(`[tallyshop-perf] startup ${name} t=${Math.round(t - origin)} dt=${Math.round(t - last)} epoch=${Date.now()}`);
  last = t;
}

/** One line with every milestone so far, + React Native's native startup marks when available. */
export function logStartupSummary(label = 'summary'): void {
  if (!STARTUP_TRACE || !sink) return;
  const parts = [...marks.entries()].map(([k, v]) => `${k}=${Math.round(v - origin)}`);
  const rn = (performance as unknown as { rnStartupTiming?: Record<string, number | null | undefined> } | undefined)?.rnStartupTiming;
  if (rn) {
    const start = typeof rn.startTime === 'number' ? rn.startTime : null;
    for (const [k, v] of Object.entries(rn)) {
      if (typeof v === 'number' && start !== null && k !== 'startTime') parts.push(`rn.${k}=${Math.round(v - start)}`);
    }
    if (start !== null) parts.push(`rn.bundleStartFromRnStart=${Math.round(origin - start)}`);
  }
  sink(`[tallyshop-perf] startup ${label} ${parts.join(' ')}`);
}

/** Test helper. */
export function resetStartupTrace(): void {
  marks.clear();
  last = origin;
}

markStartup('entry');
