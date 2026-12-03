import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { Money, StatusChip, Txt, formatMoney, useLayoutInfo, type ChipKind } from '@/ui';

import { orderChips, type OrderRow } from '../ordersList';

const PAYOUT_CHIP: Record<'paidOut' | 'partly' | 'held', ChipKind> = { paidOut: 'paidOut', partly: 'partlyPaidOut', held: 'held' };

/** One S-10 row: "#3416" + profit before ads; first item (+ "and 1 more") + "$34.00 rev."; chips. */
export function OrderRowView({ row, showShop, onPress, first }: { row: OrderRow; showShop: boolean; onPress: () => void; first: boolean }) {
  const { colors } = useTheme();
  const { stacked } = useLayoutInfo();
  const items = row.moreItems > 0 ? `${row.firstItem} ${t('orders:s10.andMore', { count: row.moreItems })}` : row.firstItem;
  const title = row.etsyOrderId ? `#${row.etsyOrderId}` : t('orders:s10.noNumber');
  const a11y = [
    title,
    showShop ? row.shopName : null,
    items,
    t('orders:s10.a11yRevenue', { amount: formatMoney(row.revenueCents) }),
    t('orders:s10.a11yProfit', { amount: formatMoney(row.profitBeforeAdsCents) }),
    // B-103: the chips on screen (Offsite, Refunded $10.00, est. label, Paid out, Needs unit cost) are read too.
    ...orderChips(row).map((c) => c.text),
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [styles.row, !first && { borderTopWidth: 1, borderTopColor: colors.border }, pressed && { backgroundColor: colors.surface2 }]}
    >
      {/* B-109: from 130 % text the order number gets its own line (never "#…"), the amounts go under it. */}
      <View style={stacked ? styles.stack : styles.line}>
        <Txt variant="headline" style={stacked ? undefined : styles.grow} numberOfLines={stacked ? undefined : 1}>
          {title}
        </Txt>
        <Money cents={row.profitBeforeAdsCents} tone="profit" size="row" />
      </View>
      <View style={stacked ? styles.stack : styles.line}>
        <Txt variant="caption" color="inkMuted" style={stacked ? undefined : styles.grow} numberOfLines={stacked ? 3 : 2}>
          {showShop ? `${row.shopName} · ${items}` : items}
        </Txt>
        <Txt variant="caption" color="inkMuted" tabular numberOfLines={1}>
          {t('orders:s10.rev', { amount: formatMoney(row.revenueCents) })}
        </Txt>
      </View>
      <View style={styles.chips}>
        {row.offsite ? <StatusChip kind="offsite" /> : null}
        {row.refundedCents > 0 ? <StatusChip kind="refunded" cents={row.refundedCents} /> : null}
        {row.labelEstimated ? <StatusChip kind="estLabel" /> : null}
        {row.payout ? <StatusChip kind={PAYOUT_CHIP[row.payout]} /> : null}
      </View>
      {row.costMissing ? (
        <Txt variant="caption" color="warnInk">
          {t('orders:s10.chips.needsCost')}
        </Txt>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 12, paddingHorizontal: 14, gap: 4, minHeight: 52 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stack: { alignItems: 'flex-start', gap: 2 },
  grow: { flex: 1, minWidth: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
});
