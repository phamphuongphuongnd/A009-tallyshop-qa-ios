import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { font, useTheme } from '@/theme';

import { statColumns, useLayoutInfo } from './layout';
import { Txt } from './Txt';

/**
 * StatTile.md: label, value (21/28 bold, tabular — pass a formatted string or a `<Money size="tile" />`), one muted
 * sub-line. `value` strings are spoken with the label.
 */
export function StatTile({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  const { colors, radius } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={typeof value === 'string' ? [label, value, sub].filter(Boolean).join(', ') : undefined}
      style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.card }]}
    >
      <Txt style={[font(500, 13, 18), { color: colors.inkMuted }]}>{label}</Txt>
      {typeof value === 'string' ? (
        <Txt numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[font(700, 21, 28, -0.01), { fontVariant: ['tabular-nums'] }]}>
          {value}
        </Txt>
      ) : (
        value
      )}
      {sub ? <Txt style={[font(400, 12, 16), { color: colors.inkMuted }]}>{sub}</Txt> : null}
    </View>
  );
}

/** 2×2 grid (gap 10); one column when two tiles would be too narrow for the text size (layout.statColumns). */
export function StatGrid({ children }: { children: ReactNode }) {
  const { content, fontScale } = useLayoutInfo();
  const cols = statColumns(content, fontScale);
  return (
    <View style={styles.grid}>
      {Children.toArray(children).map((c, i) => (
        <View key={i} style={cols === 2 ? styles.half : styles.full}>
          {c}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { borderWidth: 1, paddingVertical: 12, paddingHorizontal: 14, minHeight: 84, gap: 2, flexGrow: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexBasis: '45%', flexGrow: 1 },
  full: { flexBasis: '100%' },
});
