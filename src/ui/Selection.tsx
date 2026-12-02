import { Pressable, StyleSheet, Switch as RNSwitch, View } from 'react-native';

import { font, useTheme } from '@/theme';

import { haptics } from './haptics';
import { segmentsStacked, TOUCH_MIN, useLayoutInfo } from './layout';
import { Txt } from './Txt';

export interface Segment<V extends string> {
  value: V;
  label: string;
}

/**
 * SegmentedControl (`.seg`): `surface-2` track, the selected segment on `surface` with semibold `ink`. Each segment
 * is a 48 frame (the 36 look sits inside). When the segments would be too narrow for their words (320 dp / 200 %
 * text) they stack one per row instead of breaking mid-word.
 */
export function SegmentedControl<V extends string>({
  segments,
  value,
  onChange,
  accessibilityLabel,
}: {
  segments: readonly Segment<V>[];
  value: V;
  onChange: (v: V) => void;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const { content, fontScale } = useLayoutInfo();
  const stacked = segmentsStacked(segments.length, content, fontScale);
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[styles.seg, { backgroundColor: colors.surface2, flexDirection: stacked ? 'column' : 'row' }]}
    >
      {segments.map((s) => {
        const on = s.value === value;
        return (
          <Pressable
            key={s.value}
            onPress={() => {
              if (!on) {
                haptics.tick();
                onChange(s.value);
              }
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={s.label}
            style={stacked ? styles.segFrameStacked : styles.segFrame}
          >
            <View
              style={[
                styles.segIn,
                on && { backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(0,0,0,0.12)' },
              ]}
            >
              <Txt style={[on ? font(600, 13.5, 18) : font(500, 13.5, 18), { color: on ? colors.ink : colors.inkMuted, textAlign: 'center' }]}>
                {s.label}
              </Txt>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Switch (`.sw`) in the theme colours: `primary` on, `border-strong` off. */
export function Switch({ value, onValueChange, accessibilityLabel, disabled }: { value: boolean; onValueChange: (v: boolean) => void; accessibilityLabel: string; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.switchFrame}>
      <RNSwitch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}
        trackColor={{ false: colors.borderStrong, true: colors.primary }}
        thumbColor="#ffffff"
        ios_backgroundColor={colors.borderStrong}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { borderRadius: 12, padding: 3, gap: 2 },
  segFrame: { flex: 1, minHeight: TOUCH_MIN - 6, justifyContent: 'center' },
  segFrameStacked: { minHeight: TOUCH_MIN - 6, justifyContent: 'center' },
  segIn: { borderRadius: 10, paddingVertical: 9, paddingHorizontal: 4, minHeight: 36, justifyContent: 'center' },
  switchFrame: { minHeight: TOUCH_MIN, minWidth: TOUCH_MIN, alignItems: 'center', justifyContent: 'center' },
});
