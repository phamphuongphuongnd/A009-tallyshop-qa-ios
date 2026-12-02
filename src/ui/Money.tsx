import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { t } from '@/i18n';
import { font, useTheme } from '@/theme';

import { formatMoney, moneyA11y } from './format';
import { Txt } from './Txt';

/**
 * Money size: hero 36/40 bold (one per screen) · tile 21/28 bold · net 17/22 bold (listing card) · row 16/22 semibold
 * · body 15/20 regular (rows / key-value) · small 13/18 semibold (deltas, chips).
 */
export type MoneySize = 'hero' | 'tile' | 'net' | 'row' | 'body' | 'small';
/**
 * Colour rule (Money.md): `auto` = negative in `loss` with ▼, otherwise `ink`; `profit` = profit numbers (`profit`
 * when ≥ 0, `loss` + ▼ when negative); `plain` = always `ink`, negative still "−$" (cost columns like "−$82.34").
 */
export type MoneyTone = 'auto' | 'profit' | 'plain';

const SIZE: Record<MoneySize, TextStyle> = {
  hero: { ...font(700, 36, 40, -0.02) },
  tile: { ...font(700, 21, 28, -0.01) },
  net: font(700, 17, 22),
  row: font(600, 16, 22),
  body: font(400, 15, 20),
  small: font(600, 13, 18),
};

/** Small amber "est." tag (Money.md: `warn-ink` on `warn-soft`). */
export function EstTag({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.est, { backgroundColor: colors.warnSoft }, style]} accessibilityLabel={t('ui:money.estimatedA11y')}>
      <Text style={[font(600, 10, 14, 0.04), { color: colors.warnInk }]}>{t('common:estimated')}</Text>
    </View>
  );
}

/**
 * An amount in integer cents: "$1,234.56", tabular figures, true minus "−$50.21" with ▼ in `loss` (never colour
 * alone). `estimated` adds the "est." tag. Screen readers hear "minus $50.21, estimated".
 */
export function Money({
  cents,
  size = 'row',
  tone = 'auto',
  estimated,
  arrow = true,
  label,
  style,
  numberOfLines = 1,
}: {
  cents: number;
  size?: MoneySize;
  tone?: MoneyTone;
  estimated?: boolean;
  /** ▼ after a negative amount (default on; off for cost columns where "−" is just the sign). */
  arrow?: boolean;
  /** Spoken before the amount: "Net profit". */
  label?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const { colors } = useTheme();
  const neg = cents < 0;
  const color =
    tone === 'plain' ? colors.ink : neg ? colors.loss : tone === 'profit' ? colors.profit : colors.ink;
  const showArrow = neg && arrow && tone !== 'plain';
  const a11y = [label, moneyA11y(cents), estimated ? t('ui:money.estimatedA11y') : null].filter(Boolean).join(', ');
  const base = SIZE[size];
  return (
    <View style={styles.row} accessible accessibilityLabel={a11y}>
      <Text
        numberOfLines={numberOfLines}
        adjustsFontSizeToFit={numberOfLines === 1}
        minimumFontScale={0.7}
        style={[base, { color, fontVariant: ['tabular-nums'], flexShrink: 1 }, style]}
      >
        {formatMoney(cents)}
        {showArrow ? (
          <Text style={{ fontSize: Math.round((base.fontSize ?? 16) * (size === 'hero' ? 0.5 : 0.7)) }}>{' ▼'}</Text>
        ) : null}
      </Text>
      {estimated ? <EstTag /> : null}
    </View>
  );
}

/** "▲ $41.20 vs Oct" / "▼ $12.00 vs Oct" — direction always with an arrow and a word. */
export function Delta({ cents, suffix }: { cents: number; suffix: string }) {
  const { colors } = useTheme();
  const up = cents >= 0;
  const color = up ? colors.profit : colors.loss;
  return (
    <Txt
      style={[font(600, 13, 18), { color, fontVariant: ['tabular-nums'] }]}
      accessibilityLabel={`${up ? t('ui:money.up') : t('ui:money.down')} ${formatMoney(Math.abs(cents))} ${suffix}`}
    >
      {`${up ? '▲' : '▼'} ${formatMoney(Math.abs(cents))} ${suffix}`}
    </Txt>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  est: { borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, marginLeft: 4 },
});
