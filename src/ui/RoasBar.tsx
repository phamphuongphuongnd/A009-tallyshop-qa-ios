import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { font, useTheme } from '@/theme';

import { formatRoas } from './format';
import { Txt } from './Txt';

/**
 * Scale of the bar: 0 … 5× like the mockup (break-even 3.54× sits at 70.8 %), widened in steps of 1× when either
 * value is past 4.2× so the marker / dot never touch the end. Pure, unit-tested.
 */
export function roasScale(roas: number | null, breakEven: number | null): number {
  const top = Math.max(roas ?? 0, breakEven ?? 0);
  return top <= 4.2 ? 5 : Math.ceil(top * 1.2);
}

/**
 * RoasBar.md: track `loss-soft` left of the amber break-even marker, `profit-soft` right of it; a dot for ROAS.
 * Labels always spell both numbers ("ROAS 1.90×", "Break-even 3.54×"). No ads (`roas` null) → no dot, "ROAS —".
 * Break-even null (profit before ads ≤ 0) → no marker, "Break-even n/a". Never adds advice.
 */
export function RoasBar({ roas, breakEven }: { roas: number | null; breakEven: number | null }) {
  const { colors } = useTheme();
  const max = roasScale(roas, breakEven);
  const pct = (x: number) => `${Math.min(100, Math.max(0, (x / max) * 100))}%` as const;
  const be = breakEven == null ? null : pct(breakEven);
  const r = roas == null ? null : pct(roas);
  const roasText = `${t('ui:roas.roas')} ${formatRoas(roas)}`;
  const beText = `${t('ui:roas.breakEven')} ${breakEven == null ? t('ui:roas.na') : formatRoas(breakEven)}`;
  return (
    <View style={styles.roas} accessible accessibilityLabel={`${roasText}, ${beText}`}>
      <View style={styles.trackWrap}>
        <View style={[styles.track, { backgroundColor: be ? colors.profitSoft : colors.lossSoft }]}>
          {be ? <View style={[styles.lossPart, { width: be, backgroundColor: colors.lossSoft }]} /> : null}
        </View>
        {be ? <View style={[styles.marker, { left: be, backgroundColor: colors.warn }]} /> : null}
        {r ? <View style={[styles.dot, { left: r, backgroundColor: colors.ink, borderColor: colors.surface, boxShadow: `0 0 0 1px ${colors.ink}` }]} /> : null}
      </View>
      <View style={styles.keys}>
        <Txt style={[font(600, 13, 18), { fontVariant: ['tabular-nums'] }]}>{roasText}</Txt>
        <Txt style={[font(600, 13, 18), { color: colors.warnInk, fontVariant: ['tabular-nums'] }]}>{beText}</Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  roas: { marginTop: 12 },
  trackWrap: { height: 22, justifyContent: 'center' },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  lossPart: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  marker: { position: 'absolute', top: 0, bottom: 0, width: 3, borderRadius: 2, marginLeft: -1.5 },
  dot: { position: 'absolute', top: 2, width: 18, height: 18, borderRadius: 9, borderWidth: 3, marginLeft: -9 },
  keys: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 10 },
});
