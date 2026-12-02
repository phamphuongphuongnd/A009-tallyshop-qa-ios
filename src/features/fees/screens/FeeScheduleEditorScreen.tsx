import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { FormHeader, FormScreen, useLeaveAfterSave } from '@/features/shops/components/layout';
import { sameForm, todayIso } from '@/features/shops/logic/common';
import { t } from '@/i18n';
import { parseId } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { showSnackbar } from '@/ui';

import { FeeEditorFields, useFeeSave } from '../components/FeeEditor';
import { feeFormOf, type FeeForm } from '../logic/feeService';
import { feeActions, useFeeInitialForm, useFeeVersion } from '../logic/hooks';

/**
 * S-20a Fee schedule editor: "New version from a date" (`/settings/fees/new?shopId=`, starts from the version in force
 * today, date editable) or one version by id (`/settings/fees/{id}`). Save → "Recalculate N orders?" when old orders
 * change, then back.
 */
export default function FeeScheduleEditorScreen() {
  const params = useLocalSearchParams<{ id?: string; shopId?: string }>();
  const versionId = parseId(params.id) ?? undefined;
  const sp = useShopAndPeriod();
  const version = useFeeVersion(versionId);
  const shopId = versionId !== undefined ? (version?.shopId ?? null) : (parseId(params.shopId) ?? sp.shop?.id ?? null);
  const initialNew = useFeeInitialForm(shopId ?? 0, undefined, todayIso());
  if (shopId === null) return null;
  const initial = versionId !== undefined ? (version ? feeFormOf(version) : undefined) : initialNew;
  if (!initial) return null;
  return <Editor key={versionId ?? 'new'} shopId={shopId} versionId={versionId} initial={initial} base={version?.effectiveFrom === null} />;
}

function Editor({ shopId, versionId, initial, base }: { shopId: number; versionId?: number; initial: FeeForm; base: boolean }) {
  const [form, setForm] = useState(initial);
  const latest = useRef(initial);
  const { saved, leave } = useLeaveAfterSave();
  const saver = useFeeSave(shopId, (n) => {
    if (n > 0) showSnackbar({ message: t('listings:s08.recalculated', { count: n }) });
    else showSnackbar({ message: t('listings:s20.saved') });
    leave(() => router.back());
  });
  const set = <K extends keyof FeeForm>(k: K, v: FeeForm[K]) => {
    latest.current = { ...latest.current, [k]: v };
    setForm(latest.current);
  };
  return (
    <FormScreen
      id="S-20a"
      dirty={!sameForm(initial, form) && !saved}
      header={
        <FormHeader
          title={versionId === undefined ? t('listings:s20a.newTitle') : t('listings:s20a.title')}
          close="close"
          onClose={() => router.back()}
          action={t('listings:s20a.save')}
          onAction={() => saver.request(latest.current, versionId)}
        />
      }
    >
      <FeeEditorFields
        form={form}
        set={set}
        errors={saver.errors}
        dateEditable={!base}
        onReset={() => {
          latest.current = feeActions.usDefaults(shopId, latest.current.effectiveFrom);
          setForm(latest.current);
        }}
      />
      {saver.dialog}
    </FormScreen>
  );
}
