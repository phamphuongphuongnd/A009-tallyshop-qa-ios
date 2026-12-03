/**
 * Perf round 2 (A13: first opens 1–2.7 s): draw the light part of a screen first (header, skeleton, main numbers) and
 * the heavy part one frame later, so the tab / push responds at once and the JS work runs after a painted frame.
 *
 * Not InteractionManager: the skeleton's pulsing `Animated.loop` holds interaction handles, so
 * `runAfterInteractions` could wait for ever. rAF (the frame is committed) + a macrotask (it is drawn) is enough.
 */
import { useEffect, useState } from 'react';

/**
 * False on the first render for `key` (and again whenever `key` changes), true from the frame after. `skip` = the
 * heavy part is already cheap (cached) → true at once, no skeleton flash.
 */
export function useAfterFrame(key: string, skip = false): boolean {
  'use no memo';
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const waiting = !skip && doneKey !== key;
  useEffect(() => {
    if (!waiting) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = requestAnimationFrame(() => {
      timer = setTimeout(() => setDoneKey(key), 0);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [waiting, key]);
  return !waiting;
}
