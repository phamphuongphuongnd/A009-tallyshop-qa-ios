/**
 * S-21 Reports — product.md §5 S-21 (+ PLAN 2D decision: Format "PDF" · "CSV – orders" · "CSV – summary", one file and
 * one share sheet per export). Starts on the shop on screen (or All shops) and the month of the current period; the
 * choices are local to this screen. Export writes the file and opens the share sheet — it never says "saved"
 * (the sheet doesn't report it).
 */
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { monthOf, type IsoMonth } from '@/engine';
import { t } from '@/i18n';
import { themeShopColor } from '@/features/shell';
import { exportIO } from '@/pdf';
import { router } from '@/services/router';
import { notifyInteraction, useShopAndPeriod } from '@/state';
import { useTheme } from '@/theme';
import { Content, Footer, NavBar, showSnackbar } from '@/ui';

import { ReadErrorBoundary } from '../../payouts/components/ReadErrorBoundary';
import { ReportsBody, type PeriodKind } from '../components/ReportsBody';
import { ShopPickerSheet, YearPickerSheet, type ShopChoice } from '../components/RangePickers';
import { exportReport, ShareUnavailableError } from '../exportReport';
import { reportFileName } from '../reportFiles';
import type { ReportFormat, ReportRange } from '../reportView';
import { useReport } from '../useReport';

/** Years offered: this year back to 5 years ago (and the chosen one). */
function yearChoices(thisYear: number, chosen: number): number[] {
  const ys = Array.from({ length: 6 }, (_, i) => thisYear - i);
  return ys.includes(chosen) ? ys : [...ys, chosen].sort((a, b) => b - a);
}

function ReportsContent() {
  'use no memo';
  const sp = useShopAndPeriod();
  const thisMonth = monthOf(sp.today);
  const startMonth = monthOf(sp.period.to) > thisMonth ? thisMonth : monthOf(sp.period.to);
  const [shop, setShop] = useState<ShopChoice>(sp.isAll ? 'all' : (sp.shop?.id ?? 'all'));
  const [kind, setKind] = useState<PeriodKind>('month');
  const [month, setMonth] = useState<IsoMonth>(startMonth);
  const [year, setYear] = useState(Number(startMonth.slice(0, 4)));
  const [format, setFormat] = useState<ReportFormat>('pdf');
  const [sheet, setSheet] = useState<null | 'shop' | 'year'>(null);
  const [exporting, setExporting] = useState(false);

  const active = sp.activeShops;
  // A shop archived / deleted since it was picked → back to the shop on screen.
  const shopIds = shop === 'all' || !active.some((s) => s.id === shop) ? active.map((s) => s.id) : [shop];
  const range: ReportRange = kind === 'month' ? { kind: 'month', month } : { kind: 'year', year };
  const view = useReport(shopIds, range);
  const one = shopIds.length === 1 ? active.find((s) => s.id === shopIds[0]) : undefined;
  const fileName = reportFileName(view, format);

  const onExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportReport(exportIO, view, format, sp.today);
    } catch (e) {
      showSnackbar({ message: e instanceof ShareUnavailableError ? t('payouts:s21.shareUnavailable') : t('payouts:s21.exportFailed') });
      if (__DEV__ && !(e instanceof ShareUnavailableError)) console.warn('[2D] export failed', e);
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Content>
          <ReportsBody
            view={view}
            shopColor={one ? themeShopColor(one.color) : null}
            periodKind={kind}
            onPeriodKind={setKind}
            format={format}
            onFormat={setFormat}
            onShopPress={() => setSheet('shop')}
            month={month}
            maxMonth={thisMonth}
            onMonth={setMonth}
            onYearPress={() => setSheet('year')}
            onExport={onExport}
            exporting={exporting}
            fileName={fileName}
          />
          <Footer />
        </Content>
      </ScrollView>
      <ShopPickerSheet
        visible={sheet === 'shop'}
        onClose={() => setSheet(null)}
        value={shopIds.length === 1 ? shopIds[0] : 'all'}
        shops={active.map((s) => ({ id: s.id, name: s.name, color: themeShopColor(s.color) }))}
        allEnabled={active.length > 1}
        onPick={setShop}
      />
      <YearPickerSheet
        visible={sheet === 'year'}
        onClose={() => setSheet(null)}
        value={year}
        years={yearChoices(Number(thisMonth.slice(0, 4)), year)}
        onPick={setYear}
      />
    </>
  );
}

export default function ReportsScreen() {
  const { colors } = useTheme();
  return (
    <SafeAreaView
      id="S-21"
      edges={['top', 'bottom']}
      style={[styles.root, { backgroundColor: colors.bg }]}
      // Work done ahead (2C idle queue) waits while the user touches / scrolls, and 1 s after (as ScreenFrame does).
      onTouchStart={notifyInteraction}
      onTouchEnd={notifyInteraction}
    >
      <NavBar title={t('payouts:s21.title')} onBack={() => router.back()} />
      <ReadErrorBoundary>
        <ReportsContent />
      </ReadErrorBoundary>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingTop: 4, paddingBottom: 32 },
});
