/**
 * TEMPORARY (import speed on the emulator / A13): one logcat line per S-14 step with its time — never file contents,
 * names or amounts. Read with:  adb logcat -s ReactNativeJS | grep "tallyshop-perf\] import"
 *   import.pick ms= · import.read ms= bytes= · import.parse ms= rows= · import.preview ms= · import.write ms= orders=
 *   (+ import.write.items / import.write.db) · import.after ms= (write end → S-14d drawn) · import.total ms=
 * TODO(perf): set IMPORT_TRACE to false (or delete this file and its calls) once the numbers are in.
 */
export const IMPORT_TRACE = true;

type Sink = (line: string) => void;

const defaultSink: Sink | null = typeof process !== 'undefined' && process.env?.JEST_WORKER_ID ? null : (line) => console.log(line);
let sink: Sink | null = defaultSink;

/** Tests capture the lines; null = silent. */
export function setImportTraceSink(s: Sink | null): void {
  sink = s;
}

export const nowMs = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

export function importTrace(step: string, parts: Record<string, number | string | null | undefined>): void {
  if (!IMPORT_TRACE || !sink) return;
  const body = Object.entries(parts)
    .map(([k, v]) => `${k}=${typeof v === 'number' ? Math.round(v) : String(v)}`)
    .join(' ');
  sink(`[tallyshop-perf] import.${step} ${body}`);
}

/** Times `fn` and traces it as `step`. */
export function traced<T>(step: string, fn: () => T, extra?: (v: T) => Record<string, number | string | null | undefined>): T {
  const t0 = nowMs();
  const v = fn();
  importTrace(step, { ms: nowMs() - t0, ...(extra ? extra(v) : {}) });
  return v;
}

/** When the last write ended (S-14d traces "after" from it). */
export const lastWrite = { endedAt: null as number | null, startedAt: null as number | null };
