/**
 * S-21 Reports content (mockup "S-21 · Reports — preview then share sheet"): Shop field · Period (Month / Year) ·
 * Format (PDF · CSV – orders · CSV – summary) · month or year field · Preview card (Revenue … Net profit, sales tax
 * apart) · By listing (+ By month for a year) · Export + the file name under it. Pure presentation; the screen owns
 * the choices and the export.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { font, useTheme, type ShopColor } from '@/theme';
import {
  Button,
  Card,
  FieldShell,
  IconAllShops,
  IconChevronDown,
  IconShare,
  KeyValue,
  ListGroup,
  ListRow,
  Money,
  MonthField,
  SectionHeader,
  SegmentedControl,
  Txt,
} from '@/ui';

import { REPORT_FORMATS, type ReportFormat, type ReportView } from '../reportView';

export type PeriodKind = 'month' | 'year';

export interface ReportsBodyProps {
  view: ReportView;
  /** Shop field: the shop's dot colour, or null for All shops. */
  shopColor: ShopColor | null;
  periodKind: PeriodKind;
  onPeriodKind: (k: PeriodKind) => void;
  format: ReportFormat;
  onFormat: (f: ReportFormat) => void;
  onShopPress: () => void;
  /** Month report: the month and its picker bounds (MonthField of the UI kit). */
  month: string;
  maxMonth: string;
  onMonth: (m: string) => void;
  /** Year report: opens the year list. */
  onYearPress: () => void;
  onExport: () => void;
  exporting: boolean;
  fileName: string;
}

function PickerField({ label, value, leading, onPress }: { label?: string; value: string; leading?: ReactNode; onPress: () => void }) {
  const { colors, radius } = useTheme();
  const box = (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ? `${label}: ${value}` : value}
      style={({ pressed }) => [styles.box, { borderColor: colors.borderStrong, borderRadius: radius.btn, backgroundColor: pressed ? colors.surface2 : colors.surface }]}
    >
      {leading}
      <Txt style={[font(400, 16, 22), styles.grow]} numberOfLines={1}>
        {value}
      </Txt>
      <IconChevronDown color={colors.inkMuted} size={20} strokeWidth={2} />
    </Pressable>
  );
  return label ? <FieldShell label={label}>{box}</FieldShell> : box;
}

export function ReportsBody(p: ReportsBodyProps) {
  const { colors } = useTheme();
  const v = p.view;
  // B-13: top listings + "Other listings (n)" — never hundreds of rows in the preview.
  const table = v.table;
  const shopLeading = p.shopColor ? (
    <View style={[styles.dot, { backgroundColor: colors[p.shopColor] }]} />
  ) : (
    <IconAllShops color={colors.inkMuted} size={18} strokeWidth={2} />
  );
  return (
    <>
      <PickerField label={t('payouts:s21.shop')} value={v.shopLabel} leading={shopLeading} onPress={p.onShopPress} />
      <FieldShell label={t('payouts:s21.period')}>
        <SegmentedControl
          accessibilityLabel={t('payouts:s21.period')}
          segments={[
            { value: 'month', label: t('payouts:s21.month') },
            { value: 'year', label: t('payouts:s21.year') },
          ]}
          value={p.periodKind}
          onChange={p.onPeriodKind}
        />
      </FieldShell>
      <FieldShell label={t('payouts:s21.format')}>
        <SegmentedControl
          accessibilityLabel={t('payouts:s21.format')}
          segments={REPORT_FORMATS.map((f) => ({ value: f, label: t(`payouts:s21.formats.${f}`) }))}
          value={p.format}
          onChange={p.onFormat}
        />
      </FieldShell>
      {p.periodKind === 'month' ? (
        <MonthField label={t('payouts:s21.chooseMonth')} value={p.month} max={p.maxMonth} onChange={p.onMonth} />
      ) : (
        <PickerField label={t('payouts:s21.chooseYear')} value={v.periodLabel} onPress={p.onYearPress} />
      )}

      <Card style={styles.preview}>
        <Txt variant="caption" color="inkMuted">
          {v.previewTitle}
        </Txt>
        {v.hasData ? (
          <>
            {v.lines.map((l, i) => (
              <KeyValue
                key={l.key}
                first={i === 0}
                label={l.label}
                total={l.total}
                value={l.total ? <Money cents={l.cents} size="row" label={l.label} /> : l.text}
              />
            ))}
            <KeyValue label={v.salesTax.label} muted value={<Txt style={[font(400, 14.5, 20), { color: colors.inkMuted, fontVariant: ['tabular-nums'] }]}>{v.salesTax.text}</Txt>} />
          </>
        ) : (
          <Txt color="inkMuted" style={styles.noData}>
            {t('payouts:s21.noData')}
          </Txt>
        )}
      </Card>

      <Button label={t('payouts:s21.export')} icon={IconShare} onPress={p.onExport} loading={p.exporting} />
      {/* Progress while the file is made (PDF year ≈ seconds on an A13): "Creating tallyshop-….pdf…" */}
      <Txt variant="caption" color="inkMuted" align="center" accessibilityLiveRegion="polite">
        {p.exporting ? t('payouts:s21.creating', { name: p.fileName }) : p.fileName}
      </Txt>

      {v.hasData && v.months ? (
        <>
          <SectionHeader title={t('payouts:s21.byMonth')} />
          <ListGroup>
            {v.months.map((m) => (
              <ListRow key={m.month} title={m.label} value={<Money cents={m.totals.shopNet} size="body" label={m.label} />} />
            ))}
          </ListGroup>
        </>
      ) : null}

      {v.hasData && v.listings.length > 0 ? (
        <>
          <SectionHeader title={t('payouts:s21.byListing')} />
          <ListGroup>
            {table.rows.map((l) => (
              <ListRow
                key={`${l.shopId}:${l.listingId ?? 'shop'}`}
                title={l.name}
                subtitle={v.multiShop ? l.shopName : undefined}
                value={<Money cents={l.net} size="body" label={l.name} />}
              />
            ))}
            {table.other ? <ListRow title={table.other.name} value={<Money cents={table.other.net} size="body" label={table.other.name} />} /> : null}
          </ListGroup>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 48, borderWidth: 1.5, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  preview: { paddingVertical: 14 },
  noData: { paddingVertical: 12 },
});
