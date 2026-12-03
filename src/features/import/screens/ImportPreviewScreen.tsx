import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DataBoundary, ScreenFrame } from '@/features/profit/components/bits';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { Button, Card, IconCheck, IconChevronDown, IconError, IconImport, IconPlus, IconRefund, IconWarning, ListGroup, Txt, type IconComponent } from '@/ui';

import { ImportFrame, leaveImport } from '../components/ImportFrame';
import { importActions, useImportSession } from '../hooks';
import type { PreviewLine } from '../importPreview';

const ICON: Record<PreviewLine['key'], IconComponent> = {
  new: IconPlus,
  duplicate: IconCheck,
  updated: IconRefund,
  keptEdits: IconCheck,
  notInApp: IconWarning,
  errorRows: IconError,
};

/** S-14b Import preview — product.md §5 S-14b, mockup 09-import-csv (2nd phone). */
export default function ImportPreviewScreen() {
  return (
    <ScreenFrame id="S-14b" bottom>
      <DataBoundary>
        <ImportPreviewScreenBody />
      </DataBoundary>
    </ScreenFrame>
  );
}

function ImportPreviewScreenBody() {
  'use no memo';
  const s = useImportSession();
  const { colors } = useTheme();
  const [openErrors, setOpenErrors] = useState(false);
  const p = s.preview;
  if (!p) return <Redirect href={routes.importStart()} />;

  const next = async () => {
    const r = await importActions.continueFromPreview();
    if (r === 'match') router.push(routes.importMatch());
    else if (r === 'done') router.replace(routes.importDone());
  };
  return (
    <ImportFrame title={t('orders:s14a.title')}
      step={2}
      footer={
        <View style={styles.buttons}>
          <Button label={t('orders:s14b.cancel')} variant="secondary" style={styles.btn} onPress={leaveImport} />
          <Button label={t('orders:s14b.continue')} style={styles.btn} disabled={!p.canImport} loading={s.busy} onPress={next} />
        </View>
      }
    >
      <Card>
        <View style={styles.file}>
          <IconImport color={colors.ink} size={22} />
          <View style={styles.grow}>
            <Txt variant="headline">{p.title}</Txt>
            <Txt variant="caption" color="inkMuted">
              {[p.fileName, p.rowsText].filter(Boolean).join(' · ')}
            </Txt>
          </View>
        </View>
      </Card>

      <ListGroup>
        {p.lines.map((l) => {
          const Icon = ICON[l.key];
          const bad = l.key === 'errorRows' || l.key === 'notInApp';
          const row = (
            <View style={styles.line}>
              <View style={[styles.tile, { backgroundColor: bad ? colors.lossSoft : l.key === 'new' ? colors.profitSoft : colors.surface2 }]}>
                <Icon color={bad ? colors.loss : l.key === 'new' ? colors.profit : colors.inkMuted} size={18} />
              </View>
              <View style={styles.grow}>
                <Txt>{l.text}</Txt>
                {l.key === 'errorRows' && openErrors
                  ? p.errors.slice(0, MAX_ERRORS_SHOWN).map((e, i) => (
                      <Txt key={i} variant="caption" color="inkMuted">
                        {e.message}
                      </Txt>
                    ))
                  : null}
                {l.key === 'errorRows' && openErrors && p.errors.length > MAX_ERRORS_SHOWN ? (
                  <Txt variant="caption" color="inkMuted">
                    {t('orders:s14b.moreErrors', { count: p.errors.length - MAX_ERRORS_SHOWN })}
                  </Txt>
                ) : null}
                {l.key === 'errorRows' && !openErrors && p.errors[0] ? (
                  <Txt variant="caption" color="inkMuted" numberOfLines={2}>
                    {p.errors[0].message}
                  </Txt>
                ) : null}
              </View>
              {l.key === 'errorRows' && p.errors.length > 1 ? (
                <View style={{ transform: [{ rotate: openErrors ? '180deg' : '0deg' }] }}>
                  <IconChevronDown color={colors.inkMuted} size={18} />
                </View>
              ) : null}
            </View>
          );
          return l.key === 'errorRows' ? (
            <Pressable key={l.key} onPress={() => setOpenErrors((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: openErrors }}>
              {row}
            </Pressable>
          ) : (
            <View key={l.key}>{row}</View>
          );
        })}
      </ListGroup>

      {!p.canImport ? <Txt color="inkMuted">{t('orders:s14b.nothingToImport')}</Txt> : null}
      {s.saveError ? (
        <Txt color="loss" accessibilityLiveRegion="polite">
          {s.saveError}
        </Txt>
      ) : null}
      <Txt variant="caption" color="inkMuted">
        {t('orders:s14b.buyerNote')}
      </Txt>
    </ImportFrame>
  );
}

/** A broken 5,000-row file can list thousands of problems: the first 50 are drawn, then "…and 4,950 more". */
const MAX_ERRORS_SHOWN = 50;

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 52 },
  tile: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  btn: { flexGrow: 1, flexBasis: 130 },
});
