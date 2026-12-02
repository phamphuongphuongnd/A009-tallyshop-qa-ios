import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { RouteSheet, useLeaveAfterSave } from '@/features/shops/components/layout';
import { t } from '@/i18n';
import { parseId } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';

import { OverheadEditor } from '../components/OverheadEditor';
import { useOverheadInitialForm, useOverheadShop } from '../logic/hooks';

/**
 * S-19a as a route sheet (deep links `/settings/overheads/new?shopId=&month=` and `/settings/overheads/{id}`). S-19
 * itself opens the same form in its own bottom sheet (it knows the month the row was opened from).
 */
export default function OverheadEditorScreen() {
  const params = useLocalSearchParams<{ id?: string; shopId?: string; month?: string }>();
  const id = parseId(params.id) ?? undefined;
  const sp = useShopAndPeriod();
  const owner = useOverheadShop(id);
  const shopId = id !== undefined ? owner : (parseId(params.shopId) ?? sp.shop?.id ?? null);
  const initial = useOverheadInitialForm(shopId ?? 0, id, params.month);
  const [dirty, setDirty] = useState(false);
  const { saved, leave } = useLeaveAfterSave();
  if (shopId === null || shopId === undefined || !initial) return null;
  return (
    <RouteSheet id="S-19a" title={id !== undefined ? t('listings:s19a.title') : t('listings:s19a.newTitle')} cancel={() => router.back()} dirty={dirty && !saved}>
      <OverheadEditor shopId={shopId} id={id} initial={initial} viewedMonth={params.month} onDirty={setDirty} onDone={() => leave(() => router.back())} />
    </RouteSheet>
  );
}
