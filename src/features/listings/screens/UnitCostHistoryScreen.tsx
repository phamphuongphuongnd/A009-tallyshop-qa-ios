import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { errText } from '@/features/shops/components/errors';
import { Pair, RouteSheet } from '@/features/shops/components/layout';
import { todayIso, type FieldError } from '@/features/shops/logic/common';
import { t } from '@/i18n';
import { parseId } from '@/routes';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { Button, DateField, IconButton, IconLock, IconTrash, ListGroup, ListRow, MoneyField, SegmentedControl, formatMoney, showSnackbar } from '@/ui';

import { listingActions, useListingCosts, useUnitCostRows } from '../logic/hooks';
import { newCostRowForm, type CostRowForm, type UnitCostRow } from '../logic/unitCostService';

/**
 * S-09 Unit cost history (sheet): "$11.50 · from Nov 1, 2026" · "$9.20 · from the beginning" (+ variation name for its
 * own cost); delete (never the listing's "from the beginning" row — lock icon) with Undo; add a row (date + amount,
 * optionally for a variation). Changes → toast "Recalculated 7 orders.".
 */
export default function UnitCostHistoryScreen() {
  const params = useLocalSearchParams<{ id?: string; variationId?: string }>();
  const listingId = parseId(params.id);
  if (listingId === null) return null;
  return <History listingId={listingId} variationId={parseId(params.variationId)} />;
}

function History({ listingId, variationId }: { listingId: number; variationId: number | null }) {
  const { colors } = useTheme();
  const rows = useUnitCostRows(listingId);
  const costs = useListingCosts(listingId);
  const [form, setForm] = useState<CostRowForm>(() => ({ ...newCostRowForm(todayIso()), variationId }));
  const [errors, setErrors] = useState<Partial<Record<string, FieldError>>>({});
  const variations = costs?.variations.map((v) => v.variation) ?? [];

  const toast = (n: number, fallback?: string, undo?: () => void) => {
    const message = n > 0 ? t('listings:s08.recalculated', { count: n }) : fallback;
    if (message) showSnackbar({ message, ...(undo ? { actionLabel: t('common:actions.undo'), onAction: undo } : {}) });
  };

  const add = () => {
    const r = listingActions.addCost(listingId, form);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    setForm((f) => ({ ...f, costCents: null }));
    toast(r.value.recalculated);
  };

  const remove = (row: UnitCostRow) => {
    const r = listingActions.deleteCost(row.row.id);
    if (!r.ok) return;
    const undoRow = r.value.undo;
    toast(r.value.recalculated, t('listings:s09.rowDeleted'), () => {
      const u = listingActions.undoDeleteCost(undoRow);
      toast(u.recalculated);
    });
  };

  const rowTitle = (r: UnitCostRow) => (r.variationName ? `${formatMoney(r.costCents)} · ${r.variationName}` : formatMoney(r.costCents));
  const rowSub = (r: UnitCostRow) => (r.fromText ? t('listings:s09.fromDate', { date: r.fromText }) : t('listings:s09.fromBeginning'));

  return (
    <RouteSheet id="S-09" title={t('listings:s09.title')} action={t('listings:s09.done')} onAction={() => router.back()}>
      <ListGroup>
        {rows.map((r) => (
          <ListRow
            key={r.row.id}
            title={rowTitle(r)}
            subtitle={rowSub(r)}
            value={
              r.canDelete ? (
                <IconButton
                  icon={IconTrash}
                  color={colors.loss}
                  accessibilityLabel={t('listings:s09.deleteA11y', { amount: formatMoney(r.costCents), date: r.fromText ?? t('listings:s08.fromBeginning') })}
                  onPress={() => remove(r)}
                />
              ) : (
                <View accessibilityLabel={t('listings:s09.baseLocked')} accessible>
                  <IconLock color={colors.inkMuted} size={18} />
                </View>
              )
            }
          />
        ))}
      </ListGroup>
      {variations.length > 0 ? (
        <SegmentedControl
          accessibilityLabel={t('listings:s09.appliesTo')}
          segments={[{ value: 'listing', label: t('listings:s09.wholeListing') }, ...variations.map((v) => ({ value: String(v.id), label: v.name }))]}
          value={form.variationId === null ? 'listing' : String(form.variationId)}
          onChange={(v) => setForm((f) => ({ ...f, variationId: v === 'listing' ? null : Number(v) }))}
        />
      ) : null}
      <Pair>
        <DateField label={t('listings:s09.date')} value={form.from} onChange={(from) => from && setForm((f) => ({ ...f, from }))} error={errText(errors.from)} />
        <MoneyField label={t('listings:s09.amount')} cents={form.costCents} onChangeCents={(costCents) => setForm((f) => ({ ...f, costCents }))} error={errText(errors.costCents)} />
      </Pair>
      <Button label={t('listings:s09.addRow')} onPress={add} />
    </RouteSheet>
  );
}
