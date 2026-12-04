/**
 * Keyboard helpers shared by sheets and forms (moved into the kit from 2B's S-11 `orders/components/keyboardBar`,
 * B-102 / B-107):
 * - `useKeyboardShown` — true while the software keyboard is up;
 * - `KeyboardDoneBar` — a plain JS bar with "Done" over the keyboard (iOS only: the number keypad has no Done key).
 *   Not an InputAccessoryView: on Fabric it is attached to one field and reused across forms (A007 B-73); number
 *   fields get no `returnKeyType` on iOS, so RN adds no default toolbar that would swallow the bar's taps (A007 B-76).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Keyboard, StyleSheet, View, type KeyboardTypeOptions } from 'react-native';

import { t } from '@/i18n';
import { useTheme } from '@/theme';

import { TextButton } from './Button';
import { IS_IOS } from './platform';

const IOS = IS_IOS;

// ---- Which keypad is up? The Done bar is for the NUMBER keypad only (no Done key on iOS). A text keyboard — the backup
// password sheet — has its own Done / return key, and the bar over it covered "Save and back up" (B-113). TextField
// reports its keyboardType on focus / blur.
const NUMERIC: readonly (KeyboardTypeOptions | undefined)[] = ['decimal-pad', 'number-pad', 'numeric', 'numbers-and-punctuation', 'phone-pad'];
export const isNumericKeyboardType = (type: KeyboardTypeOptions | undefined) => NUMERIC.includes(type);

let numericFocused = false;
const numericListeners = new Set<() => void>();
const subscribeNumeric = (l: () => void) => {
  numericListeners.add(l);
  return () => numericListeners.delete(l);
};
/** A text field took / lost focus; `numeric` = it opens a number keypad. */
export function setNumericKeypad(numeric: boolean) {
  if (numeric === numericFocused) return;
  numericFocused = numeric;
  numericListeners.forEach((l) => l());
}
/** True while a field with a number keypad has focus. */
export function useNumericKeypad(): boolean {
  return useSyncExternalStore(subscribeNumeric, () => numericFocused);
}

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

/** "Done" over the keyboard (iOS only — Android keypads have their own key). Render it at the bottom of the form. */
export function KeyboardDoneBar() {
  const { colors } = useTheme();
  if (!IOS) return null;
  return (
    <View testID="keyboard-done-bar" style={[styles.bar, { backgroundColor: colors.surface2, borderTopColor: colors.border }]}>
      <TextButton label={t('common:actions.done')} maxFontSizeMultiplier={2} onPress={() => Keyboard.dismiss()} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', borderTopWidth: 1, paddingHorizontal: 8, minHeight: 44 },
});
