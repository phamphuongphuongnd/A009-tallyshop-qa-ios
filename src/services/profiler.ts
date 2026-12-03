/**
 * TEMPORARY (B-20): Hermes sampling profiler usable on RELEASE builds (how to use: docs/PROFILING.md).
 * - Cold start: flag file `/sdcard/Android/data/com.mandaglobalvn.tallyshop/files/profile-startup` (content = seconds,
 *   default 12) → sampling starts in index.ts at bundle load, dumps after N s (or at `?stop=`).
 * - Any moment: deep links `tallyshop://dev/profile?start=<label>[&seconds=N]` and `tallyshop://dev/profile?stop=<label>`.
 * Every start / dump logs `[tallyshop-perf] profile …` (path of the trace file) — read with logcat.
 * Android: modules/tallyshop-profiler (React Native's HermesSamplingProfiler). Elsewhere: HermesInternal if the
 * runtime exposes it, else a log line saying the profiler is unavailable.
 * TODO(B-20): set PROFILER_TOOL to false (or delete this file, the module, app/dev/profile.tsx and the index.ts call).
 */
import { TallyshopProfiler } from '../../modules/tallyshop-profiler';
import { perfLine } from './startupTrace';

export const PROFILER_TOOL = true;

type HermesInternalApi = {
  enableSamplingProfiler?: () => void;
  disableSamplingProfiler?: () => void;
  dumpSampledTraceToFile?: (path: string) => void;
};

let fallbackRunning = false;
let autoStop: ReturnType<typeof setTimeout> | null = null;

function hermesInternal(): HermesInternalApi | null {
  const h = (globalThis as { HermesInternal?: HermesInternalApi }).HermesInternal;
  return h && typeof h.enableSamplingProfiler === 'function' && typeof h.dumpSampledTraceToFile === 'function' ? h : null;
}

/** Starts sampling; `seconds` > 0 dumps automatically after that long. Returns the native status text. */
export function startProfiler(label: string, seconds = 0): string {
  if (!PROFILER_TOOL) return 'off';
  let status: string;
  if (TallyshopProfiler) status = TallyshopProfiler.start();
  else {
    const h = hermesInternal();
    if (!h) status = 'error: no sampling profiler in this runtime';
    else if (fallbackRunning) status = 'already';
    else {
      h.enableSamplingProfiler!();
      fallbackRunning = true;
      status = 'ok';
    }
  }
  perfLine(`profile start label=${label} seconds=${seconds} status=${status} epoch=${Date.now()}`);
  if (status === 'ok' && seconds > 0) {
    if (autoStop) clearTimeout(autoStop);
    autoStop = setTimeout(() => stopProfiler(label), seconds * 1000);
  }
  return status;
}

/** Dumps the samples and stops. Returns the trace file path or "error: …". */
export function stopProfiler(label: string): string {
  if (!PROFILER_TOOL) return 'off';
  if (autoStop) {
    clearTimeout(autoStop);
    autoStop = null;
  }
  let result: string;
  if (TallyshopProfiler) result = TallyshopProfiler.stop(label);
  else {
    const h = hermesInternal();
    if (!h || !fallbackRunning) result = 'error: not running';
    else {
      // Fallback (no native module, e.g. iOS): the app's documents folder.
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only on this fallback path
      const { Paths } = require('expo-file-system') as typeof import('expo-file-system');
      const path = `${Paths.document.uri.replace(/^file:\/\//, '')}${label.replace(/[^A-Za-z0-9_-]/g, '_')}-${Date.now()}.json`;
      h.dumpSampledTraceToFile!(path);
      h.disableSamplingProfiler?.();
      fallbackRunning = false;
      result = path;
    }
  }
  perfLine(`profile dump label=${label} file=${result} epoch=${Date.now()}`);
  return result;
}

/** index.ts, at bundle load: profile this cold start when the flag file is there (Android). */
export function startProfilerIfFlagged(): void {
  if (!PROFILER_TOOL || !TallyshopProfiler) return;
  let seconds = 0;
  try {
    seconds = TallyshopProfiler.takeStartupFlag();
  } catch {
    return;
  }
  if (seconds > 0) startProfiler('startup', seconds);
}

/** app/dev/profile.tsx: `?start=<label>[&seconds=N]` or `?stop=<label>`. */
export function handleProfileLink(params: { start?: string | string[]; stop?: string | string[]; seconds?: string | string[] }): string {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const start = one(params.start);
  const stop = one(params.stop);
  if (stop !== undefined) return stopProfiler(stop || 'manual');
  if (start !== undefined) {
    const s = Number(one(params.seconds) ?? 0);
    return startProfiler(start || 'manual', Number.isFinite(s) && s > 0 ? Math.min(s, 600) : 0);
  }
  return 'error: use ?start=<label> or ?stop=<label>';
}
