import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { font, useTheme, withAlpha, type Theme } from '@/theme';

import type { IconComponent } from './icons';
import { TOUCH_MIN } from './layout';
import { Txt } from './Txt';

/** primary 52 · secondary 48 outlined · text 48 · destructive 48 filled red · destructiveText 48 red text. */
export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'destructive' | 'destructiveText';
/** Forced look (gallery). In the app the state comes from touch, focus, disabled, loading. */
export type ButtonState = 'default' | 'pressed' | 'focused' | 'disabled' | 'loading';

export interface ButtonProps extends Pick<AccessibilityProps, 'accessibilityLabel' | 'accessibilityHint'> {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  /** sm = 40 high, 14 px label (reminder / error card actions); the touch frame still reaches 48. */
  size?: 'md' | 'sm';
  icon?: IconComponent;
  /** Full width (default for md — `.btn { width: 100% }`); sm buttons hug their label. */
  block?: boolean;
  disabled?: boolean;
  loading?: boolean;
  state?: ButtonState;
  /** Stop the label growing past this text scale (dialogs: 2 — B-106). */
  maxFontSizeMultiplier?: number;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

function colorsFor(t: Theme, variant: ButtonVariant) {
  const c = t.colors;
  switch (variant) {
    case 'primary':
      return { bg: c.primary, fg: c.onPrimary, border: undefined };
    case 'secondary':
      return { bg: 'transparent', fg: c.primary, border: c.borderStrong };
    case 'text':
      return { bg: 'transparent', fg: c.primary, border: undefined };
    case 'destructive':
      return { bg: c.loss, fg: c.onLoss, border: undefined };
    case 'destructiveText':
      return { bg: 'transparent', fg: c.loss, border: undefined };
  }
}

/** 2 px `focus` ring, 2 px outside the control (README: focus ring 2px solid, 2px offset). Never shifts layout. */
export function FocusRing({ visible, radius, children, style }: { visible: boolean; radius: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ margin: -4, padding: 2, borderWidth: 2, borderRadius: radius + 4, borderColor: visible ? colors.focus : 'transparent' }, style]}>
      {children}
    </View>
  );
}

/**
 * Button (components/Button.md). States: default, pressed (darkened), focused (ring), disabled (40 %), loading
 * (spinner replaces the label, width kept, announced busy). Labels wrap instead of clipping at 200 % text.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  block,
  disabled,
  loading,
  state,
  maxFontSizeMultiplier,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
}: ButtonProps) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const isLoading = loading || state === 'loading';
  const isDisabled = disabled || state === 'disabled';
  const sm = size === 'sm';
  const minHeight = sm ? 40 : variant === 'primary' ? t.size.buttonPrimaryH : t.size.buttonSecondaryH;
  const radius = sm ? 12 : t.radius.btn;
  const v = colorsFor(t, variant);
  const full = block ?? !sm;

  return (
    <View style={[full ? styles.block : styles.inline, style]}>
      <FocusRing visible={focused || state === 'focused'} radius={radius}>
        <Pressable
          onPress={onPress}
          disabled={isDisabled || isLoading}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityHint={accessibilityHint}
          accessibilityState={{ disabled: !!(isDisabled || isLoading), busy: !!isLoading }}
          testID={testID}
          style={{ minHeight: Math.max(minHeight, TOUCH_MIN), justifyContent: 'center', opacity: isDisabled ? 0.4 : 1 }}
        >
          {({ pressed }) => {
            const p = (pressed || state === 'pressed') && !isDisabled;
            return (
              <View
                style={[
                  styles.btn,
                  {
                    minHeight,
                    borderRadius: radius,
                    paddingHorizontal: sm ? 16 : 20,
                    backgroundColor: v.bg,
                    borderWidth: v.border ? 1.5 : 0,
                    borderColor: v.border,
                  },
                ]}
              >
                {/* Pressed = darken (ui-kit .btn.press brightness .88), drawn as a layer so it works on every variant. */}
                {p ? (
                  <View
                    pointerEvents="none"
                    style={[
                      StyleSheet.absoluteFill,
                      { borderRadius: radius, backgroundColor: v.bg === 'transparent' ? withAlpha(v.fg, 0.1) : 'rgba(0,0,0,0.12)' },
                    ]}
                  />
                ) : null}
                {/* Loading keeps the label's width (invisible) with the spinner on top. */}
                <View style={[styles.content, isLoading && styles.hidden]}>
                  {Icon ? <Icon color={v.fg} size={20} strokeWidth={2} /> : null}
                  <Txt
                    maxFontSizeMultiplier={maxFontSizeMultiplier}
                    style={[sm ? font(600, 14, 18) : font(600, 16, 20), { color: v.fg, textAlign: 'center', flexShrink: 1 }]}
                  >
                    {label}
                  </Txt>
                </View>
                {isLoading ? (
                  <View style={[StyleSheet.absoluteFill, styles.center]}>
                    <ActivityIndicator size={18} color={v.fg} />
                  </View>
                ) : null}
              </View>
            );
          }}
        </Pressable>
      </FocusRing>
    </View>
  );
}

/** Round 44 icon button (header ⚙, nav back) in a 48 touch / accessibility frame. Always needs an accessibilityLabel. */
export function IconButton({
  icon: Icon,
  onPress,
  accessibilityLabel,
  soft,
  color,
  disabled,
  testID,
}: {
  icon: IconComponent;
  onPress?: () => void;
  accessibilityLabel: string;
  /** 40 round `surface-2` (ui-kit .iconbtn.soft). */
  soft?: boolean;
  color?: string;
  disabled?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const d = soft ? 40 : 44;
  return (
    <FocusRing visible={focused} radius={24}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: !!disabled }}
        testID={testID}
        style={[styles.iconFrame, { opacity: disabled ? 0.4 : 1 }]}
      >
        {({ pressed }) => (
          <View
            style={{
              width: d,
              height: d,
              borderRadius: d / 2,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? withAlpha(t.colors.ink, 0.08) : soft ? t.colors.surface2 : 'transparent',
            }}
          >
            <Icon color={color ?? t.colors.ink} size={24} strokeWidth={2} />
          </View>
        )}
      </Pressable>
    </FocusRing>
  );
}

/** Text action in a nav bar / sheet header ("Save", "Cancel", "See all"): 16 semibold, 48 high. */
export function TextButton({
  label,
  onPress,
  tone = 'primary',
  size = 'md',
  disabled,
  maxFontSizeMultiplier,
  accessibilityLabel,
  testID,
}: {
  label: string;
  onPress?: () => void;
  maxFontSizeMultiplier?: number;
  tone?: 'primary' | 'muted' | 'loss';
  /** sm = 14 semibold (section "See all" link). */
  size?: 'md' | 'sm';
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const t = useTheme();
  const color = tone === 'loss' ? t.colors.loss : tone === 'muted' ? t.colors.inkMuted : t.colors.primary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      style={({ pressed }) => [styles.text, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}
    >
      <Txt maxFontSizeMultiplier={maxFontSizeMultiplier} style={[size === 'sm' ? font(600, 14, 20) : font(600, 16, 20), { color }]}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Floating "+" (TabBar.md): 58 square, radius 20, `primary`, `shadow-float`. The caller positions it. */
export function Fab({ onPress, accessibilityLabel, icon: Icon }: { onPress?: () => void; accessibilityLabel: string; icon: IconComponent }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.fab,
        { width: t.size.fab, height: t.size.fab, backgroundColor: t.colors.primary, boxShadow: t.shadows.float, opacity: pressed ? 0.88 : 1 },
      ]}
    >
      <Icon color={t.colors.onPrimary} size={28} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { alignSelf: 'stretch' },
  inline: { alignSelf: 'flex-start' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, overflow: 'hidden' },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexShrink: 1 },
  hidden: { opacity: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
  iconFrame: { width: TOUCH_MIN, height: TOUCH_MIN, alignItems: 'center', justifyContent: 'center' },
  text: { minHeight: TOUCH_MIN, minWidth: TOUCH_MIN, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center' },
  fab: { borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
