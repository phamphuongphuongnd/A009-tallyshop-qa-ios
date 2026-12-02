import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { CsvKind } from '@/csv';
import { GUIDE } from '@/features/guide/articles';
import { GuideLink } from '@/features/orders/components/GuideLink';
import { ShopChoice } from '@/features/orders/components/ShopChoice';
import { DataBoundary, ScreenFrame } from '@/features/profit/components/bits';
import { t } from '@/i18n';
import { parseId, routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { useTheme } from '@/theme';
import { Button, Card, IconChevronDown, IconError, IconImport, Txt } from '@/ui';

import { ImportFrame } from '../components/ImportFrame';
import { importActions, startImportSession, useImportSession } from '../hooks';
import { IMPORT_KINDS, canChooseFile } from '../importFlow';

const KIND_OF_ROUTE: Record<string, CsvKind> = { order_items: 'orderItems', orders: 'orders', deposits: 'deposits' };

/** S-14a Import CSV — choose the kind, the shop and the file (product.md §5 S-14a, mockup 09-import-csv 1st + 5th phones). */
export default function ImportChooseScreen() {
  return (
    <ScreenFrame id="S-14a" bottom>
      <DataBoundary>
        <ImportChooseScreenBody />
      </DataBoundary>
    </ScreenFrame>
  );
}

function ImportChooseScreenBody() {
  'use no memo';
  const params = useLocalSearchParams<{ kind?: string; shopId?: string }>();
  const sp = useShopAndPeriod();
  // A fresh session each time S-14a opens (the shop on screen, or the one passed; none at All shops).
  useState(() => {
    const shopId = parseId(params.shopId) ?? (sp.isAll ? null : (sp.shop?.id ?? null));
    startImportSession({ shopId, kind: params.kind ? KIND_OF_ROUTE[params.kind] : undefined });
    return true;
  });
  const s = useImportSession();
  const { colors } = useTheme();
  const [howTo, setHowTo] = useState(false);

  const choose = async () => {
    const r = await importActions.chooseFile();
    if (r === 'preview') router.push(routes.importPreview());
  };

  if (s.fileError) {
    const cut = s.fileError.indexOf('. ');
    const title = cut > 0 ? s.fileError.slice(0, cut + 1) : s.fileError;
    const body = cut > 0 ? s.fileError.slice(cut + 2) : null;
    return (
      <ImportFrame title={t('orders:s14a.title')} step={2} onBack={() => importActions.chooseKind(s.kind)}>
        <View style={styles.error} accessible accessibilityLiveRegion="assertive" accessibilityLabel={s.fileError}>
          <View style={[styles.illus, { backgroundColor: colors.lossSoft }]}>
            <IconError color={colors.loss} size={56} />
          </View>
          <Txt variant="title" align="center">
            {title}
          </Txt>
          {body ? (
            <Txt color="inkMuted" align="center">
              {body}
            </Txt>
          ) : null}
        </View>
        <Button label={t('orders:s14a.chooseAnother')} block loading={s.busy} onPress={choose} />
        <Button label={t('orders:s14a.howTo')} variant="text" onPress={() => setHowTo((h) => !h)} />
        {howTo ? <Txt color="inkMuted">{t('orders:s14a.howToSteps')}</Txt> : null}
        <GuideLink slug={GUIDE.csv} />
      </ImportFrame>
    );
  }

  return (
    <ImportFrame title={t('orders:s14a.title')}
      step={1}
      close
      footer={<Button label={t('orders:s14a.chooseFile')} icon={IconImport} block loading={s.busy} disabled={!canChooseFile(s)} onPress={choose} />}
    >
      <Txt variant="headline" accessibilityRole="header">
        {t('orders:s14a.whichFile')}
      </Txt>
      <View accessibilityRole="radiogroup" style={styles.kinds}>
        {IMPORT_KINDS.map((k) => {
          const on = s.kind === k;
          return (
            <Pressable
              key={k}
              onPress={() => importActions.chooseKind(k)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${t(`orders:s14a.kinds.${k}`)}${k === 'orderItems' ? `, ${t('orders:s14a.recommended')}` : ''}. ${t(`orders:s14a.kindHelp.${k}`)}`}
              style={({ pressed }) => [
                styles.kind,
                {
                  borderColor: on ? colors.primary : colors.border,
                  backgroundColor: on ? colors.primarySoft : pressed ? colors.surface2 : colors.surface,
                },
              ]}
            >
              <View style={[styles.radio, { borderColor: on ? colors.primary : colors.borderStrong }]}>
                {on ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
              </View>
              <View style={styles.grow}>
                <View style={styles.kindTitle}>
                  <Txt variant="headline">{t(`orders:s14a.kinds.${k}`)}</Txt>
                  {k === 'orderItems' ? (
                    <Txt variant="micro" color="primary">
                      {t('orders:s14a.recommended')}
                    </Txt>
                  ) : null}
                </View>
                <Txt variant="caption" color="inkMuted">
                  {t(`orders:s14a.kindHelp.${k}`)}
                </Txt>
              </View>
            </Pressable>
          );
        })}
      </View>

      {sp.activeShops.length > 1 ? <ShopChoice shops={sp.activeShops} value={s.shopId} onChange={importActions.chooseShop} /> : null}

      <Card>
        <Pressable onPress={() => setHowTo((h) => !h)} accessibilityRole="button" accessibilityState={{ expanded: howTo }} style={styles.howHead}>
          <Txt variant="headline" style={styles.grow}>
            {t('orders:s14a.howTo')}
          </Txt>
          <View style={{ transform: [{ rotate: howTo ? '180deg' : '0deg' }] }}>
            <IconChevronDown color={colors.ink} size={20} />
          </View>
        </Pressable>
        {howTo ? (
          <Txt variant="caption" color="inkMuted" style={styles.howBody}>
            {t('orders:s14a.howToSteps')}
          </Txt>
        ) : null}
        <GuideLink slug={GUIDE.csv} />
      </Card>
      {s.saveError ? (
        <Txt color="loss" accessibilityLiveRegion="polite">
          {s.saveError}
        </Txt>
      ) : null}
    </ImportFrame>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  kinds: { gap: 10 },
  kind: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderWidth: 1, borderRadius: 16, padding: 14, minHeight: 56 },
  kindTitle: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  howHead: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  howBody: { marginTop: 6 },
  error: { alignItems: 'center', gap: 12, paddingTop: 24 },
  illus: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
});
