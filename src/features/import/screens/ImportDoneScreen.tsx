import { Redirect } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { DataBoundary, ScreenFrame } from '@/features/profit/components/bits';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { Button, Card, IconCheck, IconWarning, Txt } from '@/ui';

import { ImportFrame, leaveImport } from '../components/ImportFrame';
import { useImportSession } from '../hooks';
import { importTrace, lastWrite, nowMs } from '../perfTrace';

/** S-14d Import done — product.md §5 S-14d, mockup 09-import-csv (4th phone). */
export default function ImportDoneScreen() {
  return (
    <ScreenFrame id="S-14d" bottom>
      <DataBoundary>
        <ImportDoneScreenBody />
      </DataBoundary>
    </ScreenFrame>
  );
}

function ImportDoneScreenBody() {
  'use no memo';
  const s = useImportSession();
  const { colors } = useTheme();
  const r = s.result;
  // TEMPORARY perf trace: write end → this screen drawn (re-renders / model rebuilds caused by the write).
  useEffect(() => {
    const end = lastWrite.endedAt;
    if (end === null) return;
    lastWrite.endedAt = null;
    const raf = requestAnimationFrame(() => {
      importTrace('after', { ms: nowMs() - end });
      if (lastWrite.startedAt !== null) importTrace('total', { ms: nowMs() - lastWrite.startedAt });
    });
    return () => cancelAnimationFrame(raf);
  }, []);
  if (!r) return <Redirect href={routes.importStart()} />;
  const [headline, ...rest] = r.lines;

  const addCosts = () => {
    leaveImport();
    // Listings filtered on "Needs unit cost"; S-08 asks for unit cost and default label.
    router.push(routes.listings({ filter: 'needs_cost' }));
  };
  const goOverview = () => {
    leaveImport();
    router.navigate(routes.overview());
  };

  return (
    <ImportFrame title="" step={4} close footer={<Button label={t('orders:s14d.goOverview')} variant="secondary" block onPress={goOverview} />}>
      <View style={styles.center} accessible accessibilityLiveRegion="polite" accessibilityLabel={r.lines.join(' ')}>
        <View style={[styles.illus, { backgroundColor: colors.profitSoft }]}>
          <IconCheck color={colors.profit} size={56} />
        </View>
        {headline ? (
          <Txt variant="title" align="center" accessibilityRole="header">
            {headline}
          </Txt>
        ) : null}
        {r.kind !== 'deposits' ? (
          <Txt color="inkMuted" align="center">
            {t('orders:s14d.calculated')}
          </Txt>
        ) : null}
        {rest.map((l, i) => (
          <Txt key={i} color="inkMuted" align="center">
            {l}
          </Txt>
        ))}
      </View>
      {r.needCostText ? (
        <Card variant="warn">
          <View style={styles.warn}>
            <IconWarning color={colors.warnInk} size={20} />
            <Txt style={styles.grow}>{r.needCostText}</Txt>
            <Button label={t('orders:s14d.addCosts')} size="sm" onPress={addCosts} />
          </View>
        </Card>
      ) : null}
    </ImportFrame>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 10, paddingTop: 24, paddingBottom: 8 },
  illus: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  warn: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  grow: { flexGrow: 1, flexBasis: 140, minWidth: 0 },
});
