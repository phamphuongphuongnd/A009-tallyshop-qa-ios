/**
 * TEMPORARY (B-17 measurements on the emulator / A13): one logcat line per backup open / restore with the time of each
 * step and which path ran (native / JS). Only timings, sizes and path names — never data, names or the password.
 * Read with:  adb logcat -s ReactNativeJS | grep tallyshop-perf
 * TODO(B-17): set BACKUP_TRACE to false (or delete this file and its calls) once the numbers are in.
 */
export const BACKUP_TRACE = true;

type Sink = (line: string) => void;

const defaultSink: Sink | null =
  typeof process !== 'undefined' && process.env?.JEST_WORKER_ID ? null : (line) => console.log(line);

let sink: Sink | null = defaultSink;

/** Tests capture the lines; null = silent. */
export function setTraceSink(s: Sink | null): void {
  sink = s;
}

export const nowMs = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

export function trace(op: string, parts: Record<string, string | number | boolean | null | undefined>): void {
  if (!BACKUP_TRACE || !sink) return;
  const body = Object.entries(parts)
    .map(([k, v]) => `${k}=${typeof v === 'number' ? Math.round(v) : String(v)}`)
    .join(' ');
  sink(`[tallyshop-perf] ${op} ${body}`);
}

/** Which implementation the last call of each kind used, and how long the one-time self-checks took. */
export const lastPath = {
  kdf: 'none' as 'none' | 'native' | 'js' | 'native-failed-js',
  kdfCheckMs: null as number | null,
  kdfNativeOk: null as boolean | null,
  /** Android: the module's own PBKDF2 choice ("use=fast …"), read at prewarm. */
  kdfImpl: null as string | null,
  aes: 'none' as 'none' | 'native' | 'js',
  inflate: 'none' as 'none' | 'native' | 'js' | 'native-failed-js',
  bulkCheckMs: null as number | null,
  bulkNativeOk: null as boolean | null,
  write: 'none' as 'none' | 'native' | 'js' | 'native-failed-js',
  writeCheckMs: null as number | null,
  writeNativeOk: null as boolean | null,
};
