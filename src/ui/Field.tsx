import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { t } from '@/i18n';
import { font, useTheme } from '@/theme';

import {
  cleanDecimalTyping,
  editHundredths,
  formatMoneyField,
  formatPercentField,
  parseMoney,
  parsePercent,
  type FieldParse,
} from './fieldInput';
import { haptics } from './haptics';
import { IconError, IconWarning } from './icons';
import { isNumericKeyboardType, setNumericKeypad } from './keyboardBar';
import { Txt } from './Txt';

/** Forced look for the gallery; in the app focus comes from the input, error / warning from props. */
export type FieldState = 'default' | 'focus' | 'error' | 'warning' | 'disabled';

interface ShellProps {
  label: string;
  optional?: boolean;
  help?: string;
  error?: string | null;
  /** Non-blocking warning (e.g. $0 unit cost): `warn` outline, `warn-ink` text. */
  warning?: string | null;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

/**
 * Label above (+ muted "(optional)"), then the control, then error (loss, icon, announced, light haptic when it
 * appears) or warning or help text under it (Field.md).
 */
export function FieldShell({ label, optional, help, error, warning, style, children }: ShellProps) {
  const { colors } = useTheme();
  const had = useRef(false);
  useEffect(() => {
    if (error && !had.current) haptics.error();
    had.current = !!error;
  }, [error]);
  return (
    <View style={[styles.field, style]}>
      <Txt variant="label" importantForAccessibility="no" accessibilityElementsHidden>
        {label}
        {optional ? <Txt style={[font(400, 14, 20), { color: colors.inkMuted }]}>{` ${t('ui:field.optional')}`}</Txt> : null}
      </Txt>
      {children}
      {error ? (
        <View style={styles.msg} accessibilityLiveRegion="assertive" accessibilityRole="alert">
          <IconError color={colors.loss} size={16} strokeWidth={2} />
          <Txt style={[font(500, 13, 18), { color: colors.loss, flex: 1 }]}>{error}</Txt>
        </View>
      ) : warning ? (
        <View style={[styles.msg, styles.msgTop]} accessibilityLiveRegion="polite">
          <IconWarning color={colors.warn} size={16} strokeWidth={2} />
          <Txt style={[font(500, 13, 18), { color: colors.warnInk, flex: 1 }]}>{warning}</Txt>
        </View>
      ) : help ? (
        <Txt style={[font(400, 12.5, 17), { color: colors.inkMuted }]} importantForAccessibility="no" accessibilityElementsHidden>
          {help}
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * Input box (`.inp`): 48 high, radius 14, `surface`, 1.5 `border-strong`; focus `primary` + 3 px `primary-soft` ring.
 * Also the box of the date / month fields (DateField.tsx).
 */
export function useBoxStyle(focused: boolean, error: boolean, warning: boolean, disabled: boolean, multiline?: boolean): ViewStyle {
  const { colors, radius } = useTheme();
  const edge = error ? colors.loss : warning ? colors.warn : focused ? colors.primary : colors.borderStrong;
  const ring = error ? colors.lossSoft : focused ? colors.primarySoft : null;
  return {
    minHeight: multiline ? 72 : 48,
    borderRadius: radius.btn,
    backgroundColor: disabled ? colors.surface2 : colors.surface,
    borderWidth: 1.5,
    borderColor: edge,
    boxShadow: ring ? `0 0 0 3px ${ring}` : undefined,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: multiline ? 'flex-start' : 'center',
    gap: 6,
    opacity: disabled ? 0.6 : 1,
  };
}

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'editable'> {
  label: string;
  optional?: boolean;
  help?: string;
  error?: string | null;
  warning?: string | null;
  /** "$" before the value. */
  prefix?: string;
  /** "%" after the value. */
  suffix?: string;
  disabled?: boolean;
  state?: FieldState;
  ref?: Ref<ComponentRef<typeof TextInput>>;
  style?: StyleProp<ViewStyle>;
}

/** Text field. Multiline = notes box (72 high). */
export function TextField({
  label,
  optional,
  help,
  error,
  warning,
  prefix,
  suffix,
  disabled,
  state,
  multiline,
  ref,
  style,
  onFocus,
  onBlur,
  ...input
}: TextFieldProps) {
  const { colors, type } = useTheme();
  const [focused, setFocused] = useState(false);
  const isError = !!error || state === 'error';
  const isWarn = !!warning || state === 'warning';
  const isDisabled = disabled || state === 'disabled';
  const box = useBoxStyle(focused || state === 'focus', isError, isWarn, !!isDisabled, multiline);
  return (
    <FieldShell label={label} optional={optional} help={help} error={error} warning={warning} style={style}>
      <View style={box}>
        {prefix ? <Txt style={[type.body, { color: colors.inkMuted }]}>{prefix}</Txt> : null}
        <TextInput
          ref={ref}
          {...input}
          multiline={multiline}
          editable={!isDisabled}
          accessibilityLabel={input.accessibilityLabel ?? label}
          accessibilityHint={error ?? warning ?? help}
          accessibilityState={{ disabled: !!isDisabled }}
          placeholderTextColor={colors.inkMuted}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          onFocus={(e) => {
            setFocused(true);
            setNumericKeypad(isNumericKeyboardType(input.keyboardType));
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            setNumericKeypad(false);
            onBlur?.(e);
          }}
          style={[type.body, styles.input, { color: colors.ink, fontVariant: ['tabular-nums'] }, multiline && styles.multi]}
        />
        {suffix ? <Txt style={[type.body, { color: colors.inkMuted }]}>{suffix}</Txt> : null}
      </View>
    </FieldShell>
  );
}

type NumberFieldBase = Omit<TextFieldProps, 'value' | 'onChangeText' | 'keyboardType' | 'prefix' | 'suffix'>;

/**
 * A decimal field holding an integer of hundredths. Saves as soon as the text is valid (A008 B-51 / B-165: a value
 * kept only on blur is lost when the user leaves with the keyboard up); blur only reformats ("1,650.00").
 */
function useHundredthsField(
  value: number | null,
  onChange: (v: number | null) => void,
  parse: (s: string) => FieldParse,
  display: (v: number | null) => string,
  tooLarge: string,
) {
  const [editing, setEditing] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  return {
    value: editing ?? display(value),
    bad,
    onFocus: () => setEditing(editHundredths(value)),
    onChangeText: (s: string) => {
      const clean = cleanDecimalTyping(s);
      setEditing(clean);
      const p = parse(clean);
      setBad(p.error ? tooLarge : null);
      if (!p.error) onChange(p.value);
    },
    onBlur: () => setEditing(null),
  };
}

export interface MoneyFieldProps extends NumberFieldBase {
  /** Integer cents (null = empty). */
  cents: number | null;
  onChangeCents: (cents: number | null) => void;
}

/** USD amount: "$" prefix, numeric keypad, 2 decimals, thousands commas on blur, no negatives. */
export function MoneyField({ cents, onChangeCents, error, onFocus, onBlur, ...rest }: MoneyFieldProps) {
  const f = useHundredthsField(cents, onChangeCents, parseMoney, formatMoneyField, t('ui:field.moneyTooLarge'));
  return (
    <TextField
      {...rest}
      prefix="$"
      keyboardType="decimal-pad"
      inputMode="decimal"
      value={f.value}
      error={error ?? f.bad}
      onFocus={(e) => {
        f.onFocus();
        onFocus?.(e);
      }}
      onChangeText={f.onChangeText}
      onBlur={(e) => {
        f.onBlur();
        onBlur?.(e);
      }}
    />
  );
}

export interface PercentFieldProps extends NumberFieldBase {
  /** Basis points: 6.50 % = 650 (null = empty). */
  basisPoints: number | null;
  onChangeBasisPoints: (bp: number | null) => void;
}

/** Percent 0–100, 2 decimals, "%" suffix. */
export function PercentField({ basisPoints, onChangeBasisPoints, error, onFocus, onBlur, ...rest }: PercentFieldProps) {
  const f = useHundredthsField(basisPoints, onChangeBasisPoints, parsePercent, formatPercentField, t('ui:field.percentTooLarge'));
  return (
    <TextField
      {...rest}
      suffix="%"
      keyboardType="decimal-pad"
      inputMode="decimal"
      value={f.value}
      error={error ?? f.bad}
      onFocus={(e) => {
        f.onFocus();
        onFocus?.(e);
      }}
      onChangeText={f.onChangeText}
      onBlur={(e) => {
        f.onBlur();
        onBlur?.(e);
      }}
    />
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  msg: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  msgTop: { alignItems: 'flex-start' },
  input: { flex: 1, minHeight: 44, paddingVertical: 10, paddingHorizontal: 0 },
  multi: { minHeight: 68, paddingTop: 12, textAlignVertical: 'top' },
});
