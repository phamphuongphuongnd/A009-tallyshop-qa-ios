/**
 * S-11 / S-13 with the keyboard up (B-102, iPhone SE): the number keypad of iOS has no Done key, and the sticky
 * "Live summary" + "Save" block over the keyboard left no room for the form. Here:
 * - `useKeyboardShown` — the screen moves the sticky block into the scrolling form while the keyboard is up;
 * - `KeyboardDoneBar` — a plain JS bar over the keyboard with "Done" (iOS). Not an InputAccessoryView: on Fabric it
 *   is attached to one field and reused across forms (A007 B-73); and number fields get no `returnKeyType` on iOS, so
 *   RN adds no default toolbar that would swallow the bar's taps (A007 B-76);
 * - `useFocusedFieldInView` — after the keyboard opens (iOS sends it again on every field change), the focused field
 *   is scrolled above the keyboard. Android scrolls its focused field itself.
 */
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { TextButton } from '@/ui';

const IOS = Platform.OS === 'ios';

export function useKeyboardShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(IOS ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener(IOS ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

/** "Done" over the keyboard (iOS only — Android keypads have their own key). */
export function KeyboardDoneBar() {
  const { colors } = useTheme();
  if (!IOS) return null;
  return (
    <View style={[styles.bar, { backgroundColor: colors.surface2, borderTopColor: colors.border }]}>
      <TextButton label={t('orders:s11.keyboardDone')} onPress={() => Keyboard.dismiss()} />
    </View>
  );
}

type Measurable = { measureInWindow?: (cb: (x: number, y: number, width: number, height: number) => void) => void };

/** Room kept between the focused field and the top of the keyboard area (the Done bar sits there). */
const MARGIN = 16;

/**
 * Keeps the focused field visible in `scroll` when the keyboard opens. Pass `onScroll` to the ScrollView (with
 * `scrollEventThrottle`) so the offset is known.
 */
export function useFocusedFieldInView(scroll: RefObject<ComponentRef<typeof ScrollView> | null>) {
  const offset = useRef(0);
  useEffect(() => {
    if (!IOS) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      clearTimeout(timer);
      // After the KeyboardAvoidingView has shrunk the scroll area.
      timer = setTimeout(() => {
        const field = TextInput.State.currentlyFocusedInput() as unknown as Measurable | null;
        const view = scroll.current as unknown as Measurable | null;
        const measureField = field?.measureInWindow?.bind(field);
        const measureView = view?.measureInWindow?.bind(view);
        if (!measureField || !measureView) return;
        measureView((_vx, vy, _vw, vh) => {
          measureField((_fx, fy, _fw, fh) => {
            const below = fy + fh + MARGIN - (vy + vh);
            const above = vy + MARGIN - fy;
            if (below > 0) scroll.current?.scrollTo({ y: offset.current + below, animated: true });
            else if (above > 0) scroll.current?.scrollTo({ y: Math.max(0, offset.current - above), animated: true });
          });
        });
      }, 60);
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [scroll]);
  return {
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = e.nativeEvent.contentOffset.y;
    },
  };
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', borderTopWidth: 1, paddingHorizontal: 8, minHeight: 44 },
});
