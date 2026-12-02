import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { FIXED, font, useTheme, type ShopColor } from '@/theme';

import { formatMoney, formatPercent, formatRoas } from './format';
import { useLayoutInfo } from './layout';
import { Money } from './Money';
import { StatusChip, type ChipKind } from './StatusChip';
import { Txt } from './Txt';

/** 48 (list) or 72 (detail) listing photo, radius 10; without a photo the name's initial on the shop colour. */
export function ListingThumb({ name, photoUri, shopColor, size = 48 }: { name: string; photoUri?: string | null; shopColor: ShopColor; size?: number }) {
  const { colors, radius } = useTheme();
  const box = { width: size, height: size, borderRadius: radius.img };
  if (photoUri) {
    return <Image source={{ uri: photoUri }} style={box} contentFit="cover" accessibilityIgnoresInvertColors accessible={false} />;
  }
  return (
    <View style={[box, styles.initial, { backgroundColor: colors[shopColor] }]} importantForAccessibility="no-hide-descendants">
      <Txt allowFontScaling={false} style={[font(700, Math.round(size * 0.375), Math.round(size * 0.45)), { color: FIXED.onShop }]}>
        {name.trim().charAt(0).toUpperCase()}
      </Txt>
    </View>
  );
}

export interface ListingCardProps {
  name: string;
  photoUri?: string | null;
  shopName: string;
  shopColor: ShopColor;
  /** All shops: shop dot + name before the sales line. */
  showShop?: boolean;
  sold: number;
  revenueCents: number;
  netCents: number;
  /** Net / revenue in %, null without sales. */
  marginPct: number | null;
  roas: number | null;
  /** null = n/a (loses money before ads). */
  breakEven: number | null;
  status: ChipKind;
  onPress?: () => void;
}

/**
 * ListingCard.md: photo, name (2 lines), "7 sold · $234.60 revenue", Net profit + margin on the right, footer with
 * ROAS, Break-even and the status chip. From 130 % text the card stacks vertically.
 */
export function ListingCard(p: ListingCardProps) {
  const { colors, radius } = useTheme();
  const { stacked } = useLayoutInfo();
  const sales = t('ui:listing.sales', { count: p.sold, revenue: formatMoney(p.revenueCents) });
  const margin = p.marginPct == null ? null : formatPercent(p.marginPct);
  const roas = formatRoas(p.roas);
  const be = p.breakEven == null ? t('ui:roas.na') : formatRoas(p.breakEven);
  const a11y = [
    p.name,
    p.showShop ? p.shopName : null,
    sales,
    `${t('ui:listing.net')} ${formatMoney(p.netCents)}`,
    margin ? `${t('ui:listing.margin')} ${margin}` : null,
    `${t('ui:roas.roas')} ${roas}`,
    `${t('ui:roas.breakEven')} ${be}`,
  ]
    .filter(Boolean)
    .join(', ');

  const right = (
    <View style={stacked ? styles.rtStacked : styles.rt}>
      <Money cents={p.netCents} size="net" tone="profit" arrow={false} />
      {margin ? (
        <Txt style={[font(500, 12.5, 17), { color: p.marginPct! < 0 ? colors.loss : colors.inkMuted, fontVariant: ['tabular-nums'] }]}>{margin}</Txt>
      ) : null}
    </View>
  );

  return (
    <Pressable
      onPress={p.onPress}
      disabled={!p.onPress}
      accessibilityRole={p.onPress ? 'button' : undefined}
      accessibilityLabel={a11y}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? colors.surface2 : colors.surface, borderColor: colors.border, borderRadius: radius.card },
      ]}
    >
      <View style={stacked ? styles.topStacked : styles.top}>
        <ListingThumb name={p.name} photoUri={p.photoUri} shopColor={p.shopColor} size={stacked ? 56 : 48} />
        <View style={styles.mid}>
          <Txt numberOfLines={stacked ? 3 : 2} style={font(600, 15, 20)}>
            {p.name}
          </Txt>
          <View style={styles.subRow}>
            {p.showShop ? <View style={[styles.dot, { backgroundColor: colors[p.shopColor] }]} /> : null}
            <Txt style={[font(400, 12.5, 17), { color: colors.inkMuted, flexShrink: 1 }]}>
              {p.showShop ? `${p.shopName} · ${sales}` : sales}
            </Txt>
          </View>
        </View>
        {stacked ? null : right}
      </View>
      {stacked ? right : null}
      <View style={[stacked ? styles.ftStacked : styles.ft, { borderTopColor: colors.border }]}>
        <Txt style={[font(500, 12.5, 16), { color: colors.inkMuted }]}>
          {`${t('ui:roas.roas')} `}
          <Txt style={[font(600, 12.5, 16), { fontVariant: ['tabular-nums'] }]}>{roas}</Txt>
        </Txt>
        <Txt style={[font(500, 12.5, 16), { color: colors.inkMuted }]}>
          {`${t('ui:roas.breakEven')} `}
          <Txt style={[font(600, 12.5, 16), { fontVariant: ['tabular-nums'] }]}>{be}</Txt>
        </Txt>
        <StatusChip kind={p.status} large={stacked} style={stacked ? null : styles.chipRight} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, paddingTop: 14, paddingHorizontal: 14, paddingBottom: 12 },
  top: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  topStacked: { gap: 8 },
  mid: { flex: 1, minWidth: 0, gap: 2 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  rt: { alignItems: 'flex-end' },
  rtStacked: { alignItems: 'flex-start', marginTop: 6 },
  initial: { alignItems: 'center', justifyContent: 'center' },
  ft: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 6,
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  ftStacked: { gap: 6, marginTop: 8, paddingTop: 10, borderTopWidth: 1, alignItems: 'flex-start' },
  chipRight: { marginLeft: 'auto' },
});
