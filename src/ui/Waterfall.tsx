import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { font, useTheme } from '@/theme';

import { formatMoney, moneyA11y } from './format';
import { useLayoutInfo } from './layout';
import { Money } from './Money';
import { Txt } from './Txt';

export interface WaterfallStep {
  label: string;
  /** Cost as a positive amount in cents (shown "−$82.34"). */
  cents: number;
  /** One sentence shown when the row is tapped ("Etsy fees: transaction 6.5%, …"). */
  explain?: string;
}

export interface WaterfallBar {
  label: string;
  cents: number;
  kind: 'rev' | 'cost' | 'net';
  /** Bar position on the Revenue scale, 0…1. */
  left: number;
  width: number;
  explain?: string;
}

/**
 * Bars of Waterfall.md on the Revenue scale: Revenue full width, each cost a floating segment hanging from what is
 * left (clamped at 0 once costs pass revenue), Net profit from 0 with its size. Pure, unit-tested.
 */
export function waterfallBars(revenue: { label: string; cents: number; explain?: string }, steps: WaterfallStep[], net: { label: string; cents: number; explain?: string }): WaterfallBar[] {
  const scale = Math.max(revenue.cents, 1);
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const out: WaterfallBar[] = [{ ...revenue, kind: 'rev', left: 0, width: revenue.cents > 0 ? 1 : 0 }];
  let running = revenue.cents;
  for (const s of steps) {
    const top = Math.max(0, running);
    const bottom = Math.max(0, running - s.cents);
    out.push({ ...s, kind: 'cost', left: clamp(bottom / scale), width: clamp((top - bottom) / scale) });
    running -= s.cents;
  }
  out.push({ ...net, kind: 'net', left: 0, width: clamp(Math.abs(net.cents) / scale) });
  return out;
}

/**
 * Horizontal waterfall Revenue → … → Net profit (Waterfall.md). Every row shows its amount; tapping a row with an
 * `explain` sentence shows it under the row. From 130 % text the bar goes under label + amount.
 */
export function Waterfall({
  revenueCents,
  steps,
  netCents,
  revenueLabel,
  netLabel,
  revenueExplain,
  netExplain,
}: {
  revenueCents: number;
  steps: WaterfallStep[];
  netCents: number;
  revenueLabel?: string;
  netLabel?: string;
  revenueExplain?: string;
  netExplain?: string;
}) {
  const { colors } = useTheme();
  const { stacked } = useLayoutInfo();
  const [open, setOpen] = useState<number | null>(null);
  const bars = waterfallBars(
    { label: revenueLabel ?? t('ui:waterfall.revenue'), cents: revenueCents, explain: revenueExplain },
    steps,
    { label: netLabel ?? t('ui:waterfall.net'), cents: netCents, explain: netExplain },
  );

  return (
    <View style={styles.wf}>
      {bars.map((b, i) => {
        const tot = b.kind === 'net';
        const fill = b.kind === 'rev' ? colors.primary : b.kind === 'cost' ? colors.loss : b.cents < 0 ? colors.loss : colors.profit;
        const name = (
          <Txt numberOfLines={stacked ? undefined : 1} style={[tot ? font(700, 12.5, 16) : font(500, 12.5, 16), { color: tot ? colors.ink : colors.inkMuted }, !stacked && styles.n]}>
            {b.label}
          </Txt>
        );
        const value =
          b.kind === 'cost' ? (
            <Txt style={[font(600, 12.5, 16), { fontVariant: ['tabular-nums'] }]}>{formatMoney(-b.cents)}</Txt>
          ) : (
            <Money cents={b.cents} size="small" tone={tot ? 'profit' : 'plain'} arrow={false} style={font(600, 12.5, 16)} />
          );
        const track = (
          <View style={[styles.track, { backgroundColor: colors.surface2 }, stacked && styles.trackStacked]}>
            <View
              style={[
                styles.bar,
                { left: `${b.left * 100}%`, width: `${b.width * 100}%`, backgroundColor: fill, opacity: b.kind === 'cost' ? 0.55 : 1 },
              ]}
            />
          </View>
        );
        const amount = b.kind === 'cost' ? moneyA11y(-b.cents) : moneyA11y(b.cents);
        return (
          <Pressable
            key={`${b.label}-${i}`}
            disabled={!b.explain}
            onPress={() => setOpen(open === i ? null : i)}
            accessibilityRole={b.explain ? 'button' : undefined}
            accessibilityLabel={`${b.label}, ${amount}`}
            accessibilityHint={b.explain ? t('ui:waterfall.explainHint') : undefined}
            accessibilityState={b.explain ? { expanded: open === i } : undefined}
          >
            {stacked ? (
              <View style={styles.rowStacked}>
                <View style={styles.head}>
                  {name}
                  {value}
                </View>
                {track}
              </View>
            ) : (
              <View style={styles.row}>
                {name}
                {track}
                <View style={styles.v}>{value}</View>
              </View>
            )}
            {open === i && b.explain ? (
              <Txt style={[font(400, 13, 18), { color: colors.inkMuted, marginTop: 4 }]}>{b.explain}</Txt>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wf: { gap: 7, marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 20 },
  n: { width: 84 },
  track: { flex: 1, height: 14, borderRadius: 4, overflow: 'hidden' },
  trackStacked: { flex: 0, alignSelf: 'stretch' },
  bar: { position: 'absolute', top: 0, bottom: 0, borderRadius: 4 },
  v: { width: 76, alignItems: 'flex-end' },
  rowStacked: { gap: 4 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
});
