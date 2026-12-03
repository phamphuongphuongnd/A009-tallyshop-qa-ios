/**
 * B-35: work that must not compete with the cold start's first numbers (the Overview model build is ~1–1.5 s of JS on
 * the emulator). `runAfterStartup(fn, delayMs)` runs `fn` `delayMs` after Overview first shows its numbers
 * (`startupDone()`, called by markStartup('numbers')), or after FALLBACK_MS from bundle load when no Overview comes
 * (onboarding, the lock screen, a deep link to another screen).
 * Not the trace: this stays when STARTUP_TRACE is turned off.
 */
export const STARTUP_FALLBACK_MS = 6000;

let done = false;
const waiting: { fn: () => void; delayMs: number }[] = [];

function flush(): void {
  if (done) return;
  done = true;
  for (const w of waiting.splice(0)) setTimeout(w.fn, w.delayMs);
}

const fallback = setTimeout(flush, STARTUP_FALLBACK_MS);

/** Overview's numbers are on screen (or the start is over some other way). Idempotent. */
export function startupDone(): void {
  clearTimeout(fallback);
  flush();
}

/** Runs `fn` `delayMs` after the first numbers (at once + delay when they are already there). */
export function runAfterStartup(fn: () => void, delayMs = 0): () => void {
  if (done) {
    const id = setTimeout(fn, delayMs);
    return () => clearTimeout(id);
  }
  const entry = { fn, delayMs };
  waiting.push(entry);
  return () => {
    const i = waiting.indexOf(entry);
    if (i >= 0) waiting.splice(i, 1);
  };
}

export function isStartupDone(): boolean {
  return done;
}

/** Test helper. */
export function resetAfterStartupForTests(): void {
  done = false;
  waiting.length = 0;
}
