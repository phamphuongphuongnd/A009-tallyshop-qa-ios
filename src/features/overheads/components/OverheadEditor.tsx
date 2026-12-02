/**
 * S-19a overhead form (inside S-19's bottom sheet, or the `/settings/overheads/...` route sheet): quick picks,
 * Name, Amount + Month, "Repeats monthly", "Charged by Etsy", Save, Delete (Undo).
 */
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { errText } from '@/features/shops/components/errors';
import { Pair } from '@/features/shops/components/layout';
import { sameForm, type FieldError } from '@/features/shops/logic/common';
import { t } from '@/i18n';
import { Button, IconTrash, ListGroup, ListRow, MoneyField, MonthField, Switch, TextField, Txt, showSnackbar } from '@/ui';

import { overheadActions } from '../logic/hooks';
import { applySuggestion, OVERHEAD_NAME_MAX, OVERHEAD_SUGGESTIONS, type OverheadForm } from '../logic/overheadService';

export function OverheadEditor({
  shopId,
  id,
  initial,
  viewedMonth,
  onDone,
  onDirty,
}: {
  shopId: number;
  id?: number;
  initial: OverheadForm;
  /** Month header the row was opened from (ends a repeating series there when switched off). */
  viewedMonth?: string;
  onDone: () => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const [form, setForm] = useState(initial);
  const latest = useRef(initial);
  const [errors, setErrors] = useState<Partial<Record<string, FieldError>>>({});
  const update = (next: OverheadForm) => {
    latest.current = next;
    setForm(next);
    onDirty?.(!sameForm(initial, next));
  };
  const set = <K extends keyof OverheadForm>(k: K, v: OverheadForm[K]) => {
    update({ ...latest.current, [k]: v });
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const save = () => {
    const r = overheadActions.save(shopId, latest.current, { id, viewedMonth });
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    onDirty?.(false);
    onDone();
  };
  const remove = () => {
    if (id === undefined) return;
    const r = overheadActions.delete(id);
    if (!r.ok) return;
    const row = r.value;
    onDirty?.(false);
    showSnackbar({ message: t('listings:s19.deleted'), actionLabel: t('common:actions.undo'), onAction: () => overheadActions.undoDelete(row) });
    onDone();
  };

  return (
    <View style={styles.body}>
      {id === undefined ? (
        <View style={styles.chips} accessibilityLabel={t('listings:s19a.quickPicks')}>
          {OVERHEAD_SUGGESTIONS.map((s) => (
            <Button key={s.key} size="sm" variant="secondary" label={t(`listings:s19a.suggestions.${s.key}`)} onPress={() => update(applySuggestion(latest.current, s.key))} />
          ))}
        </View>
      ) : null}
      <TextField label={t('listings:s19a.name')} value={form.name} onChangeText={(v) => set('name', v)} maxLength={OVERHEAD_NAME_MAX + 10} error={errText(errors.name)} />
      <Pair>
        <MoneyField label={t('listings:s19a.amount')} cents={form.amountCents} onChangeCents={(c) => set('amountCents', c)} error={errText(errors.amountCents)} />
        <MonthField label={t('listings:s19a.month')} value={form.month} onChange={(m) => set('month', m)} error={errText(errors.month)} />
      </Pair>
      <ListGroup>
        <ListRow
          title={t('listings:s19a.repeats')}
          subtitle={t('listings:s19a.repeatsHelp')}
          value={<Switch value={form.repeats} onValueChange={(v) => set('repeats', v)} accessibilityLabel={t('listings:s19a.repeats')} />}
        />
        <ListRow
          title={t('listings:s19a.chargedByEtsy')}
          subtitle={t('listings:s19a.chargedByEtsyHelp')}
          value={<Switch value={form.chargedByEtsy} onValueChange={(v) => set('chargedByEtsy', v)} accessibilityLabel={t('listings:s19a.chargedByEtsy')} />}
        />
      </ListGroup>
      {errors.form ? <Txt color="loss">{errText(errors.form)}</Txt> : null}
      <Button label={t('listings:s19a.save')} onPress={save} />
      {id !== undefined ? <Button variant="destructiveText" icon={IconTrash} label={t('listings:s19a.delete')} onPress={remove} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
