import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FormHeader, FormScreen } from '@/features/shops/components/layout';
import { sameForm } from '@/features/shops/logic/common';
import { t } from '@/i18n';
import { parseId, routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { useTheme } from '@/theme';
import { Button, ConfirmDialog, EmptyState, IconCheck, IconSettings, ListGroup, ListRow, TextButton, showSnackbar } from '@/ui';

import { FeeEditorFields, useFeeSave } from '../components/FeeEditor';
import { feeFormOf, type FeeForm, type FeeVersionRow } from '../logic/feeService';
import { feeActions, useFeeVersions } from '../logic/hooks';

/**
 * S-20 Fee schedule of one shop (mockup: versions on top, the selected version's rates below, Save in the header):
 * "US standard · from the beginning" · "Custom · from Jan 1, 2027"; "New version from a date" (S-20a); reset to US
 * defaults; delete a dated version; Save → "Recalculate N orders?" when old orders change.
 */
export default function FeeSchedulesScreen() {
  const params = useLocalSearchParams<{ shopId?: string }>();
  const sp = useShopAndPeriod();
  const shopId = parseId(params.shopId) ?? sp.shop?.id ?? sp.activeShops[0]?.id ?? null;
  const rows = useFeeVersions(shopId ?? 0);
  const [selected, setSelected] = useState<number | null>(null);
  if (shopId === null || rows.length === 0) {
    return (
      <FormScreen id="S-20" header={<FormHeader title={t('listings:s20.title')} onClose={() => router.back()} />}>
        <EmptyState icon={IconSettings} title={t('listings:s20.noShop')} />
      </FormScreen>
    );
  }
  const row = rows.find((r) => r.version.id === selected) ?? rows.find((r) => r.current) ?? rows[0];
  return <VersionScreen key={`${row.version.id}`} shopId={shopId} rows={rows} row={row} onSelect={setSelected} />;
}

function VersionScreen({ shopId, rows, row, onSelect }: { shopId: number; rows: FeeVersionRow[]; row: FeeVersionRow; onSelect: (id: number) => void }) {
  const { colors } = useTheme();
  const initial = feeFormOf(row.version);
  const [form, setForm] = useState<FeeForm>(initial);
  const latest = useRef(initial);
  const [switchTo, setSwitchTo] = useState<number | null>(null);
  const [deleteAsk, setDeleteAsk] = useState<number | null>(null);
  const [savedAt, setSavedAt] = useState(initial);
  const saver = useFeeSave(shopId, (n) => {
    setSavedAt(latest.current);
    showSnackbar({ message: n > 0 ? t('listings:s08.recalculated', { count: n }) : t('listings:s20.saved') });
  });
  const dirty = !sameForm(savedAt, form);

  const set = <K extends keyof FeeForm>(k: K, v: FeeForm[K]) => {
    latest.current = { ...latest.current, [k]: v };
    setForm(latest.current);
  };
  const select = (id: number) => {
    if (id === row.version.id) return;
    if (dirty) setSwitchTo(id);
    else onSelect(id);
  };

  return (
    <FormScreen
      id="S-20"
      dirty={dirty}
      header={<FormHeader title={t('listings:s20.title')} onClose={() => router.back()} action={t('listings:s20a.save')} onAction={() => saver.request(latest.current, row.version.id)} />}
    >
      <ListGroup>
        {rows.map((r) => {
          const on = r.version.id === row.version.id;
          return (
            <ListRow
              key={r.version.id}
              title={r.label}
              subtitle={r.fromText ? t('listings:s09.fromDate', { date: r.fromText }) : t('listings:s09.fromBeginning')}
              selected={on}
              value={on ? <IconCheck color={colors.primary} size={20} strokeWidth={2.5} /> : undefined}
              chevron={!on}
              onPress={() => select(r.version.id)}
              accessibilityHint={r.current ? t('listings:s20.current') : undefined}
            />
          );
        })}
      </ListGroup>
      <FeeEditorFields
        form={form}
        set={set}
        errors={saver.errors}
        dateEditable={row.version.effectiveFrom !== null}
        onReset={() => {
          latest.current = feeActions.usDefaults(shopId, latest.current.effectiveFrom);
          setForm(latest.current);
        }}
        extra={
          <View style={styles.block}>
            <Button variant="secondary" label={t('listings:s20.newVersion')} onPress={() => router.push(routes.feeScheduleNew(shopId))} />
            {row.canDelete ? (
              <View style={styles.center}>
                <TextButton tone="loss" label={t('listings:s20.deleteVersion')} onPress={() => setDeleteAsk(feeActions.planDelete(shopId, row.version.id).count)} />
              </View>
            ) : null}
          </View>
        }
      />
      {saver.dialog}
      <ConfirmDialog
        visible={switchTo !== null}
        title={t('listings:s20.switchTitle')}
        cancelLabel={t('common:actions.keepEditing')}
        confirmLabel={t('common:actions.discard')}
        destructive
        onCancel={() => setSwitchTo(null)}
        onConfirm={() => {
          const id = switchTo;
          setSwitchTo(null);
          if (id !== null) onSelect(id);
        }}
      />
      <ConfirmDialog
        visible={deleteAsk !== null}
        title={t('listings:s20.deleteTitle')}
        body={deleteAsk ? t('listings:s20.deleteBody', { count: deleteAsk }) : t('listings:s20.deleteBodyNone')}
        confirmLabel={t('common:actions.delete')}
        destructive
        onCancel={() => setDeleteAsk(null)}
        onConfirm={() => {
          setDeleteAsk(null);
          const r = feeActions.delete(shopId, row.version.id);
          if (r.ok) showSnackbar({ message: r.value.recalculated > 0 ? t('listings:s08.recalculated', { count: r.value.recalculated }) : t('listings:s20.deleted') });
        }}
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  center: { alignItems: 'center' },
});
