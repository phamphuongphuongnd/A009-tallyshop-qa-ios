import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { FIXED, font, useTheme } from '@/theme';

import { IconButton, TextButton } from './Button';
import { FieldShell, useBoxStyle, type FieldState } from './Field';
import { formatDate, formatMonth, monthName } from './format';
import { IconBack, IconCalendar, IconChevronRight } from './icons';
import { stackRows, TOUCH_MIN, useLayoutInfo } from './layout';
import { Sheet } from './Overlays';
import { clampIso, dateToIso, isoToDate, rangeOrderError } from './dates';
import { Txt } from './Txt';
import { IS_ANDROID, IS_IOS } from './platform';

/**
 * Date inputs (Field.md): ISO strings only ('YYYY-MM-DD', months 'YYYY-MM'), never Date objects in state — no time
 * zone shift. Android opens the system date dialog; iOS a bottom panel with the native inline calendar (own JS bar,
 * no InputAccessoryView — fact ios-keypad-bar-and-fontscale). Pure helpers are unit-tested in pure.test.ts.
 */

export { clampIso, dateToIso, isoToDate, rangeOrderError } from './dates';

interface PickerOptions {
  value: string | null;
  onChange: (iso: string | null) => void;
  min?: string;
  max?: string;
  /** Offer "From the beginning" (value null). */
  allowBeginning?: boolean;
  beginningLabel?: string;
  /** Where the calendar opens when the value is empty (default: today, clamped). */
  initial?: string;
}

/** open() shows the platform picker; render `modal` (iOS panel; null on Android). */
function useDatePicker({ value, onChange, min, max, allowBeginning, beginningLabel, initial }: PickerOptions) {
  const { colors, dark, radius, size } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(new Date());
  const start = isoToDate(clampIso(value ?? initial ?? dateToIso(new Date()), min, max));
  const minDate = min ? isoToDate(min) : undefined;
  const maxDate = max ? isoToDate(max) : undefined;
  const beginning = beginningLabel ?? t('ui:date.beginning');

  const open = () => {
    if (IS_ANDROID) {
      DateTimePickerAndroid.open({
        value: start,
        mode: 'date',
        minimumDate: minDate,
        maximumDate: maxDate,
        neutralButton: allowBeginning ? { label: beginning } : undefined,
        onChange: (event, date) => {
          if (event.type === 'set' && date) onChange(dateToIso(date));
          else if (event.type === 'neutralButtonPressed') onChange(null);
        },
      });
    } else {
      setDraft(start);
      setIosOpen(true);
    }
  };

  const modal =
    IS_IOS ? (
      <Modal visible={iosOpen} transparent animationType="fade" onRequestClose={() => setIosOpen(false)}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: FIXED.scrim }]}
          onPress={() => setIosOpen(false)}
          accessible={false}
          importantForAccessibility="no"
        />
        <View
          style={[
            styles.iosPanel,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.sheet,
              borderTopRightRadius: radius.sheet,
              paddingBottom: Math.max(insets.bottom, 12),
              maxWidth: size.contentMax,
              // B-106: never taller than the screen; the bar stays on top, the calendar scrolls.
              maxHeight: height - insets.top - 16,
            },
          ]}
        >
          <View style={styles.iosBar}>
            <TextButton label={t('common:actions.cancel')} tone="muted" maxFontSizeMultiplier={2} onPress={() => setIosOpen(false)} />
            {allowBeginning ? (
              <TextButton
                label={beginning}
                maxFontSizeMultiplier={2}
                onPress={() => {
                  setIosOpen(false);
                  onChange(null);
                }}
              />
            ) : null}
            <TextButton
              label={t('common:actions.done')}
              maxFontSizeMultiplier={2}
              onPress={() => {
                setIosOpen(false);
                onChange(dateToIso(draft));
              }}
            />
          </View>
          <ScrollView bounces={false} style={styles.iosScroll}>
          <DateTimePicker
            value={draft}
            mode="date"
            display="inline"
            themeVariant={dark ? 'dark' : 'light'}
            accentColor={colors.primary}
            minimumDate={minDate}
            maximumDate={maxDate}
            onChange={(_, d) => d && setDraft(d)}
          />
          </ScrollView>
        </View>
      </Modal>
    ) : null;

  return { open, modal, isOpen: iosOpen };
}

/** The tappable box of a date / month field: value (or placeholder) + calendar icon. */
function PickerBox({
  text,
  placeholder,
  a11yLabel,
  hint,
  onPress,
  active,
  error,
  disabled,
}: {
  text: string | null;
  placeholder: string;
  a11yLabel: string;
  hint?: string;
  onPress: () => void;
  active: boolean;
  error: boolean;
  disabled?: boolean;
}) {
  const { colors, type } = useTheme();
  const box = useBoxStyle(active, error, false, !!disabled);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${a11yLabel}, ${text ?? placeholder}`}
      accessibilityHint={hint ?? t('ui:date.hint')}
      accessibilityState={{ disabled: !!disabled }}
      style={box}
    >
      <Txt style={[type.body, styles.boxText, { color: text ? colors.ink : colors.inkMuted }]}>{text ?? placeholder}</Txt>
      <IconCalendar color={colors.inkMuted} size={20} strokeWidth={2} />
    </Pressable>
  );
}

export interface DateFieldProps {
  label: string;
  /** 'YYYY-MM-DD', or null (empty / "From the beginning" with `allowBeginning`). */
  value: string | null;
  onChange: (iso: string | null) => void;
  min?: string;
  max?: string;
  /** null shows "From the beginning" and the picker offers it (fee schedules, unit-cost history). */
  allowBeginning?: boolean;
  beginningLabel?: string;
  placeholder?: string;
  optional?: boolean;
  help?: string;
  error?: string | null;
  disabled?: boolean;
  state?: FieldState;
  style?: StyleProp<ViewStyle>;
}

/** Date field: "Nov 24, 2026"; tap → system date picker. */
export function DateField({ label, value, onChange, min, max, allowBeginning, beginningLabel, placeholder, optional, help, error, disabled, state, style }: DateFieldProps) {
  const picker = useDatePicker({ value, onChange, min, max, allowBeginning, beginningLabel });
  const text = value ? formatDate(value) : allowBeginning ? (beginningLabel ?? t('ui:date.beginning')) : null;
  return (
    <FieldShell label={label} optional={optional} help={help} error={error} style={style}>
      <PickerBox
        text={text}
        placeholder={placeholder ?? t('ui:date.placeholder')}
        a11yLabel={label}
        onPress={picker.open}
        active={picker.isOpen || state === 'focus'}
        error={!!error || state === 'error'}
        disabled={disabled || state === 'disabled'}
      />
      {picker.modal}
    </FieldShell>
  );
}

export interface DateRangeFieldProps {
  label: string;
  from: string | null;
  to: string | null;
  onChange: (range: { from: string | null; to: string | null }) => void;
  min?: string;
  max?: string;
  fromLabel?: string;
  toLabel?: string;
  help?: string;
  /** Screen's own error; "End date is before the start date." is built in. */
  error?: string | null;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

function RangeEnd({ label, value, onChange, min, max, error, disabled }: { label: string; value: string | null; onChange: (v: string | null) => void; min?: string; max?: string; error: boolean; disabled?: boolean }) {
  const picker = useDatePicker({ value, onChange, min, max });
  return (
    <View style={styles.end}>
      <Txt variant="caption" color="inkMuted" importantForAccessibility="no" accessibilityElementsHidden>
        {label}
      </Txt>
      <PickerBox
        text={value ? formatDate(value) : null}
        placeholder={t('ui:date.placeholder')}
        a11yLabel={label}
        onPress={picker.open}
        active={picker.isOpen}
        error={error}
        disabled={disabled}
      />
      {picker.modal}
    </View>
  );
}

/**
 * From / To pair (S-05 Custom period, reports): each end limits the other's picker; the error sits under the pair.
 * Side by side on a phone, stacked from 130 % text or under ~300 dp.
 */
export function DateRangeField({ label, from, to, onChange, min, max, fromLabel, toLabel, help, error, disabled, style }: DateRangeFieldProps) {
  const { content, fontScale } = useLayoutInfo();
  const order = rangeOrderError(from, to);
  const shown = error ?? (order ? t('ui:date.rangeOrder') : null);
  const stacked = stackRows(fontScale) || content < 300;
  return (
    <FieldShell label={label} help={help} error={shown} style={style}>
      <View style={stacked ? styles.rangeStacked : styles.range}>
        <RangeEnd label={fromLabel ?? t('ui:date.from')} value={from} onChange={(v) => onChange({ from: v, to })} min={min} max={to ?? max} error={!!shown} disabled={disabled} />
        <RangeEnd label={toLabel ?? t('ui:date.to')} value={to} onChange={(v) => onChange({ from, to: v })} min={from ?? min} max={max} error={!!shown} disabled={disabled} />
      </View>
    </FieldShell>
  );
}

export interface MonthFieldProps {
  label: string;
  /** 'YYYY-MM' or null. */
  value: string | null;
  onChange: (month: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  optional?: boolean;
  help?: string;
  error?: string | null;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Month field: "Nov 2026"; tap → sheet with ‹ year › and a 3 × 4 month grid (no native month picker on Android). */
export function MonthField({ label, value, onChange, min, max, placeholder, optional, help, error, disabled, style }: MonthFieldProps) {
  const now = new Date();
  const current = value ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(Number(current.slice(0, 4)));
  const minYear = min ? Number(min.slice(0, 4)) : -Infinity;
  const maxYear = max ? Number(max.slice(0, 4)) : Infinity;
  return (
    <FieldShell label={label} optional={optional} help={help} error={error} style={style}>
      <PickerBox
        text={value ? formatMonth(value) : null}
        placeholder={placeholder ?? t('ui:date.monthPlaceholder')}
        a11yLabel={label}
        hint={t('ui:date.monthHint')}
        onPress={() => {
          setYear(Number(current.slice(0, 4)));
          setOpen(true);
        }}
        active={open}
        error={!!error}
        disabled={disabled}
      />
      {/* Mounted only while open (one gesture handler less per field on long forms). */}
      {open ? (
        <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
          <MonthGrid
            year={year}
            value={value}
            min={min}
            max={max}
            onYear={(y) => setYear(Math.min(maxYear, Math.max(minYear, y)))}
            canPrev={year - 1 >= minYear}
            canNext={year + 1 <= maxYear}
            onPick={(m) => {
              setOpen(false);
              onChange(m);
            }}
          />
        </Sheet>
      ) : null}
    </FieldShell>
  );
}

/** Year stepper + 12 months; outside [min, max] disabled. Also drawn in the gallery. */
export function MonthGrid({
  year,
  value,
  min,
  max,
  onYear,
  onPick,
  canPrev = true,
  canNext = true,
}: {
  year: number;
  value: string | null;
  min?: string;
  max?: string;
  onYear: (y: number) => void;
  onPick: (month: string) => void;
  canPrev?: boolean;
  canNext?: boolean;
}) {
  const { colors, radius } = useTheme();
  const cells: ReactNode[] = [];
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, '0')}`;
    const off = (!!min && key < min) || (!!max && key > max);
    const on = key === value;
    cells.push(
      <Pressable
        key={key}
        disabled={off}
        onPress={() => onPick(key)}
        accessibilityRole="button"
        accessibilityLabel={formatMonth(key)}
        accessibilityState={{ selected: on, disabled: off }}
        style={({ pressed }) => [
          styles.cell,
          {
            borderRadius: radius.btn,
            backgroundColor: on ? colors.primary : pressed ? colors.surface2 : 'transparent',
            opacity: off ? 0.4 : 1,
          },
        ]}
      >
        <Txt style={[on ? font(600, 15, 20) : font(500, 15, 20), { color: on ? colors.onPrimary : colors.ink }]}>{monthName(m)}</Txt>
      </Pressable>,
    );
  }
  return (
    <View style={styles.grid}>
      <View style={styles.yearRow}>
        <IconButton icon={IconBack} accessibilityLabel={t('ui:date.prevYear')} onPress={() => onYear(year - 1)} disabled={!canPrev} />
        <Txt accessibilityRole="header" style={[font(600, 17, 22), { fontVariant: ['tabular-nums'] }]}>
          {String(year)}
        </Txt>
        <IconButton icon={IconChevronRight} accessibilityLabel={t('ui:date.nextYear')} onPress={() => onYear(year + 1)} disabled={!canNext} />
      </View>
      <View style={styles.cells}>{cells}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  boxText: { flex: 1, paddingVertical: 12, fontVariant: ['tabular-nums'] },
  iosPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, alignSelf: 'center', width: '100%', paddingHorizontal: 12 },
  iosScroll: { flexGrow: 0, flexShrink: 1 },
  iosBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' },
  range: { flexDirection: 'row', gap: 10 },
  rangeStacked: { gap: 10 },
  end: { flex: 1, gap: 4 },
  grid: { gap: 8 },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cells: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 },
  cell: { width: '33.33%', minHeight: TOUCH_MIN, alignItems: 'center', justifyContent: 'center' },
});
