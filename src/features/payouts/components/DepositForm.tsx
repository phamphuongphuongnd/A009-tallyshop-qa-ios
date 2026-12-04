/**
 * S-18 Deposit editor content (mockup 11-payouts.png, 4th phone): Date + Amount side by side (stacked at large text),
 * Note (optional), the duplicate question as a yellow card ("A $120.00 deposit on Nov 24 already exists. Add
 * another?" — Save then reads "Add another"), Save, Delete (editing only). At All shops "Which shop?" comes first.
 * Saving goes through `onSave` (the screen calls `saveDeposit`) so this renders in Jest without a database.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Id, IsoDate } from '@/engine';
import { t } from '@/i18n';
import { font, useTheme, type ShopColor } from '@/theme';
import { Button, Card, DateField, ListGroup, ListRow, MoneyField, TextField, Txt, useLayoutInfo } from '@/ui';

import type { DepositErrors, SaveDepositResult } from '../depositService';

export interface DepositFormValues {
  shopId: number | null;
  depositDate: IsoDate;
  amountCents: number | null;
  note: string;
}

export interface DepositFormProps {
  initial: DepositFormValues;
  /** Editing an existing deposit (shows Delete). */
  editing: boolean;
  /** "Which shop?" choices (active shops) when `initial.shopId` is null. */
  shops: { id: number; name: string; color: ShopColor }[];
  onSave: (values: DepositFormValues & { shopId: number }, allowDuplicate: boolean) => SaveDepositResult;
  onDelete?: () => void;
  /** Values differ from `initial` (the screen's discard guard). */
  onDirtyChange?: (dirty: boolean) => void;
  /**
   * B-107: the sheet header carries Save (reachable above a keyboard at any text size). With `submitRef` the form puts
   * its submit function there and hides its own Save button; `onDuplicateChange` tells the header to read "Add another".
   */
  submitRef?: { current: (() => void) | null };
  onDuplicateChange?: (duplicate: boolean) => void;
  /** Start from these values instead of `initial` (the draft "Restore" brings back, B-45); dirty is then judged against `initial`. */
  draft?: DepositFormValues | null;
  /** Every change of the values (the screen keeps them for a draft). */
  onValuesChange?: (values: DepositFormValues) => void;
}

const same = (a: DepositFormValues, b: DepositFormValues) =>
  a.shopId === b.shopId && a.depositDate === b.depositDate && a.amountCents === b.amountCents && a.note.trim() === b.note.trim();

export function DepositForm({ initial, editing, shops, onSave, onDelete, onDirtyChange, submitRef, onDuplicateChange, draft, onValuesChange }: DepositFormProps) {
  const { colors } = useTheme();
  const { stacked } = useLayoutInfo();
  const [values, setValues] = useState(draft ?? initial);
  const [errors, setErrors] = useState<DepositErrors>({});
  const [duplicate, setDuplicate] = useState<string | null>(null);
  // The header's Save calls the latest `save` (fresh values); an effect, not a render-time write.
  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!submitRef) return;
    submitRef.current = () => saveRef.current();
    return () => {
      submitRef.current = null;
    };
  }, [submitRef]);

  const update = (patch: Partial<DepositFormValues>) => {
    const next = { ...values, ...patch };
    setValues(next);
    // A new date or amount is a new question.
    if ('depositDate' in patch || 'amountCents' in patch || 'shopId' in patch) {
      setDuplicate(null);
      onDuplicateChange?.(false);
    }
    if ('amountCents' in patch) setErrors((e) => ({ ...e, amount: undefined }));
    if ('depositDate' in patch) setErrors((e) => ({ ...e, date: undefined }));
    onDirtyChange?.(!same(next, initial));
    onValuesChange?.(next);
  };

  const save = () => {
    if (values.shopId === null) return; // "Which shop?" comes first
    const r = onSave({ ...values, shopId: values.shopId }, duplicate !== null);
    if (r.kind === 'invalid') setErrors(r.errors);
    else if (r.kind === 'duplicate') {
      setDuplicate(r.message);
      onDuplicateChange?.(true);
    }
  };
  useEffect(() => {
    saveRef.current = save;
  });

  if (values.shopId === null) {
    return (
      <View style={styles.col}>
        <Txt variant="headline" accessibilityRole="header">
          {t('payouts:s18.whichShop')}
        </Txt>
        <ListGroup>
          {shops.map((s) => (
            <ListRow
              key={s.id}
              leading={<View style={[styles.dot, { backgroundColor: colors[s.color] }]} />}
              title={s.name}
              chevron
              onPress={() => update({ shopId: s.id })}
            />
          ))}
        </ListGroup>
      </View>
    );
  }
  return (
    <View style={styles.col}>
      <View style={stacked ? styles.col : styles.two}>
        <View style={stacked ? undefined : styles.half}>
          <DateField label={t('payouts:s18.date')} value={values.depositDate} onChange={(d) => d && update({ depositDate: d })} error={errors.date} />
        </View>
        <View style={stacked ? undefined : styles.half}>
          <MoneyField label={t('payouts:s18.amount')} cents={values.amountCents} onChangeCents={(c) => update({ amountCents: c })} error={errors.amount} />
        </View>
      </View>
      <TextField
        label={t('payouts:s18.note')}
        optional
        placeholder={t('payouts:s18.notePlaceholder')}
        value={values.note}
        onChangeText={(note) => update({ note })}
        maxLength={200}
        returnKeyType="done"
      />
      {duplicate ? (
        <Card variant="warn">
          <Txt style={[font(400, 14.5, 20), { color: colors.ink }]} accessibilityRole="alert">
            {duplicate}
          </Txt>
        </Card>
      ) : null}
      {submitRef ? null : <Button label={duplicate ? t('payouts:s18.addAnother') : t('payouts:s18.save')} onPress={save} />}
      {editing && onDelete ? <Button label={t('payouts:s18.delete')} variant="destructiveText" onPress={onDelete} /> : null}
    </View>
  );
}

/** Deposit id from the route, or null for "Add deposit". */
export const parseId = (v: string | string[] | undefined): Id | null => {
  const s = Array.isArray(v) ? v[0] : v;
  const n = Number(s);
  return s && Number.isInteger(n) && n > 0 ? n : null;
};

const styles = StyleSheet.create({
  col: { gap: 14 },
  two: { flexDirection: 'row', gap: 12 },
  half: { flex: 1, minWidth: 0 },
  dot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 4 },
});
