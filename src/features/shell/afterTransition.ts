import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';

import { markStartup } from '@/services/startupTrace';

let transitions = 0;

type Listenable = { addListener?: (event: string, cb: () => void) => (() => void) | undefined };

/**
 * B-21 (S-07 2.2 s on the A13, mostly UI thread): false until the screen's push animation has ended (native stack
 * `transitionEnd`), so the heavy part (waterfall, lists) is laid out after the slide, not before it. `fallbackMs`
 * covers a screen shown without an animation (deep link, first screen) or a navigator without the event.
 */
export function useAfterTransition(fallbackMs = 450): boolean {
  'use no memo';
  const navigation = useNavigation() as unknown as Listenable;
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done) return;
    // Trace (1A's sink): which one ended the wait — r7 saw `more` ~730 ms after `render` = the 650 ms fallback, i.e. the
    // event may not reach this screen's navigation on the device.
    const finish = (by: 'event' | 'fallback') => () => {
      markStartup(`transition.${++transitions}.${by}`);
      setDone(true);
    };
    const unsubscribe = navigation.addListener?.('transitionEnd', finish('event'));
    const timer = setTimeout(finish('fallback'), fallbackMs);
    return () => {
      unsubscribe?.();
      clearTimeout(timer);
    };
  }, [navigation, done, fallbackMs]);
  return done;
}
