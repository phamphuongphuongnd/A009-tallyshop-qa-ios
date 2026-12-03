import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { EstTag, IconChevronDown, Money, Txt, formatMoney } from '@/ui';

import type { OrderSummary } from '../orderForm';

const DASH = '—';

/** S-11 "Tóm tắt sống (dính đáy, thu gọn được)": Revenue · Etsy fees (open: the 4 fees) · Label · Unit cost · Profit · Payout. */
export function LiveSummary({ summary }: { summary: OrderSummary | null }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(true);
  const [fees, setFees] = useState(false);
  if (!summary) return null;
  // B-18: with a wrong amount (discount > price…) every number would be nonsense → "—" and a hint.
  const bad = summary.invalid;
  const minus = (c: number) => (bad ? DASH : formatMoney(-c));
  const plain = (c: number) => (bad ? DASH : formatMoney(c));
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={t('orders:s11.summary.title')}
        style={styles.head}
      >
        <Txt variant="caption" color="inkMuted" style={styles.grow}>
          {t('orders:s11.summary.title')}
        </Txt>
        <View style={{ transform: [{ rotate: open ? '0deg' : '180deg' }] }}>
          <IconChevronDown color={colors.inkMuted} size={18} />
        </View>
      </Pressable>
      {open ? (
        <>
          {bad ? (
            <Txt variant="caption" color="loss">
              {t('orders:s11.summary.fixErrors')}
            </Txt>
          ) : null}
          <Row label={t('orders:s11.summary.revenue')} value={plain(summary.revenueCents)} />
          <Pressable onPress={() => setFees((f) => !f)} accessibilityRole="button" accessibilityState={{ expanded: fees }}>
            <Row label={t('orders:s11.summary.etsyFees')} value={minus(summary.etsyFeesCents)} chevron={fees ? 'up' : 'down'} />
          </Pressable>
          {fees ? (
            <View style={styles.sub}>
              <Row small label={t('orders:s11.summary.transaction')} value={minus(summary.transactionCents)} />
              <Row
                small
                label={`${t('orders:s11.summary.processing')}${summary.processingEstimated ? '' : ` · ${t('orders:s12.money.fromEtsy')}`}`}
                value={minus(summary.processingCents)}
              />
              <Row small label={t('orders:s11.summary.renewal')} value={minus(summary.renewalCents)} />
              {summary.offsiteCents > 0 ? <Row small label={t('orders:s11.summary.offsite')} value={minus(summary.offsiteCents)} /> : null}
            </View>
          ) : null}
          <Row
            label={`${t('orders:s11.summary.label')}`}
            est={summary.labelEstimated}
            extra={` · ${t('orders:s11.summary.unitCost')}`}
            value={bad ? DASH : `${minus(summary.labelCents)} · ${minus(summary.unitCostCents)}`}
          />
          <View style={[styles.line, styles.total, { borderTopColor: colors.border }]}>
            <Txt variant="headline" style={styles.grow}>
              {t('orders:s11.summary.profitBeforeAds')}
            </Txt>
            {bad ? (
              <Txt variant="headline" tabular>
                {DASH}
              </Txt>
            ) : (
              <Money cents={summary.profitBeforeAdsCents} tone="profit" size="net" />
            )}
          </View>
          <Row muted label={t('orders:s11.summary.estimatedPayout')} value={plain(summary.estimatedPayoutCents)} />
        </>
      ) : null}
    </View>
  );
}

function Row({
  label,
  value,
  est,
  extra,
  small,
  muted,
  chevron,
}: {
  label: string;
  value: string;
  est?: boolean;
  extra?: string;
  small?: boolean;
  muted?: boolean;
  chevron?: 'up' | 'down';
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.line} accessible accessibilityLabel={`${label}${est ? `, ${t('orders:s11.summary.est')}` : ''}${extra ?? ''}, ${value}`}>
      <View style={[styles.grow, styles.lbl]}>
        <Txt variant={small ? 'caption' : 'body'} color={muted || small ? 'inkMuted' : 'ink'}>
          {label}
        </Txt>
        {est ? <EstTag /> : null}
        {extra ? (
          <Txt variant={small ? 'caption' : 'body'} color={muted || small ? 'inkMuted' : 'ink'}>
            {extra}
          </Txt>
        ) : null}
        {chevron ? (
          <View style={{ transform: [{ rotate: chevron === 'up' ? '180deg' : '0deg' }] }}>
            <IconChevronDown color={colors.inkMuted} size={16} />
          </View>
        ) : null}
      </View>
      <Txt variant={small ? 'caption' : 'body'} tabular numberOfLines={1} color={muted || small ? 'inkMuted' : 'ink'}>
        {value}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  grow: { flex: 1, minWidth: 0 },
  lbl: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 30 },
  total: { borderTopWidth: 1, marginTop: 4, paddingTop: 6 },
  sub: { paddingLeft: 12 },
});
