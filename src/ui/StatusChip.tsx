import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { t } from '@/i18n';
import { font, useTheme, type ColorKey } from '@/theme';

import { formatMoney } from './format';
import {
  IconAds,
  IconCheck,
  IconClock,
  IconClose,
  IconLoss,
  IconRefund,
  IconWarning,
  type IconComponent,
} from './icons';
import { Txt } from './Txt';

/**
 * StatusChip.md — a state named with an icon and a word, never colour alone.
 * Listing: profitable · belowBreakEven · losingMoney · noSales · noAds · losesBeforeAds.
 * Order / payout: offsite · refunded (amount) · estLabel · paidOut · partlyPaidOut · held. `est` = the bare tag.
 */
export type ChipKind =
  | 'profitable'
  | 'belowBreakEven'
  | 'losingMoney'
  | 'noSales'
  | 'noAds'
  | 'losesBeforeAds'
  | 'offsite'
  | 'refunded'
  | 'estLabel'
  | 'paidOut'
  | 'partlyPaidOut'
  | 'held'
  | 'est';

type Tone = 'ok' | 'warn' | 'bad' | 'mute' | 'info';

const KIND: Record<ChipKind, { tone: Tone; icon?: IconComponent }> = {
  profitable: { tone: 'ok', icon: IconCheck },
  belowBreakEven: { tone: 'warn', icon: IconWarning },
  losingMoney: { tone: 'bad', icon: IconLoss },
  noSales: { tone: 'mute', icon: IconClose },
  noAds: { tone: 'mute', icon: IconAds },
  losesBeforeAds: { tone: 'bad', icon: IconLoss },
  offsite: { tone: 'info', icon: IconAds },
  refunded: { tone: 'bad', icon: IconRefund },
  estLabel: { tone: 'mute' },
  paidOut: { tone: 'ok', icon: IconCheck },
  partlyPaidOut: { tone: 'warn', icon: IconClock },
  held: { tone: 'warn', icon: IconClock },
  est: { tone: 'warn' },
};

const TONE: Record<Tone, { bg: ColorKey; fg: ColorKey }> = {
  ok: { bg: 'profitSoft', fg: 'profit' },
  warn: { bg: 'warnSoft', fg: 'warnInk' },
  bad: { bg: 'lossSoft', fg: 'loss' },
  mute: { bg: 'surface2', fg: 'inkMuted' },
  info: { bg: 'primarySoft', fg: 'primary' },
};

/** The chip's words ("Refunded $10.00"), also its accessibility label. */
export function chipLabel(kind: ChipKind, cents?: number): string {
  if (kind === 'refunded') return t('ui:chip.refunded', { amount: formatMoney(cents ?? 0) });
  return t(`ui:chip.${kind}`);
}

/** 26 high pill: 14 icon + 12/600 word. Larger text grows the pill (min height, not fixed). */
export function StatusChip({ kind, cents, large, style }: { kind: ChipKind; cents?: number; large?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const k = KIND[kind];
  const tone = TONE[k.tone];
  const fg = colors[tone.fg];
  const Icon = k.icon;
  const label = chipLabel(kind, cents);
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[
        styles.chip,
        large ? styles.large : null,
        { backgroundColor: colors[tone.bg], paddingLeft: Icon ? (large ? 12 : 8) : large ? 14 : 10 },
        style,
      ]}
    >
      {Icon ? <Icon color={fg} size={large ? 18 : 14} strokeWidth={2.4} /> : null}
      <Txt style={[large ? font(600, 15, 20) : font(600, 12, 16), { color: fg, fontVariant: ['tabular-nums'] }]}>{label}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    minHeight: 26,
    paddingRight: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  large: { minHeight: 36, paddingRight: 14, gap: 6 },
});
