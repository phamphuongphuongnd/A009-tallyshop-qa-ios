import { useEffect, useState } from 'react';

/**
 * B-11 (A13 first open: UI thread 1.49 s): mount a screen in stages — stage 0 on the first commit (what the eye needs
 * first), then one stage per frame up to `last`. Each stage waits for a frame and a macrotask so the UI thread can lay
 * out and draw the previous one before the next batch of rows arrives.
 */
export function useStagedRender(last: number): number {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (stage >= last) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = requestAnimationFrame(() => {
      timer = setTimeout(() => setStage((s) => Math.min(last, s + 1)), 0);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
    };
  }, [stage, last]);
  return stage;
}
