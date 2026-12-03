import { useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';

type Listenable = { addListener?: (event: string, cb: () => void) => (() => void) | undefined };

/**
 * B-21 (S-07 2.2 s on the A13, mostly UI thread): false until the screen's push animation has ended (native stack
 * `transitionEnd`), so the heavy part (waterfall, lists) is laid out after the slide, not before it. `fallbackMs`
 * covers a screen shown without an animation (deep link, first screen) or a navigator without the event.
 */
export function useAfterTransition(fallbackMs = 650): boolean {
  'use no memo';
  const navigation = useNavigation() as unknown as Listenable;
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done) return;
    const finish = () => setDone(true);
    const unsubscribe = navigation.addListener?.('transitionEnd', finish);
    const timer = setTimeout(finish, fallbackMs);
    return () => {
      unsubscribe?.();
      clearTimeout(timer);
    };
  }, [navigation, done, fallbackMs]);
  return done;
}
