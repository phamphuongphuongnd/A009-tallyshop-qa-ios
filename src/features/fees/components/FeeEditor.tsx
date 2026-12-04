/**
 * S-20 / S-20a editor fields (shared by the version screen and the "New version from a date" screen) + the Save flow
 * "Recalculate N orders?" [Cancel] [Recalculate].
 */
import { useState, type ReactNode } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { errText } from '@/features/shops/components/errors';
import { Pair } from '@/features/shops/components/layout';
import { formatShortDate, type FieldError } from '@/features/shops/logic/common';
import { t } from '@/i18n';
import { openOutsideApp } from '@/lock/external';
import { ConfirmDialog, DateField, ListGroup, ListRow, MoneyField, PercentField, Switch, TextButton, Txt } from '@/ui';

import { ETSY_FEES_POLICY_URL, type FeeForm } from '../logic/feeService';
import { feeActions } from '../logic/hooks';

type Errors = Partial<Record<string, FieldError>>;

export function FeeEditorFields({
  form,
  set,
  errors,
  dateEditable,
  onReset,
  extra,
}: {
  form: FeeForm;
  set: <K extends keyof FeeForm>(k: K, v: FeeForm[K]) => void;
  errors: Errors;
  /** Dated versions: "Effective from" field; the base version reads "From the beginning". */
  dateEditable: boolean;
  onReset: () => void;
  /** Between the fields and the reset link (S-20 "New version from a date"). */
  extra?: ReactNode;
}) {
  const sw = (k: 'refundTxn' | 'refundProc' | 'refundOffsite' | 'renewalOn', label: string) => (
    <ListRow title={label} value={<Switch value={form[k]} onValueChange={(v) => set(k, v)} accessibilityLabel={label} />} />
  );
  return (
    <>
      {dateEditable ? (
        <DateField label={t('listings:s20a.effectiveFrom')} value={form.effectiveFrom} onChange={(v) => set('effectiveFrom', v)} error={errText(errors.effectiveFrom)} />
      ) : null}
      <Pair>
        <PercentField label={t('listings:s20a.txn')} basisPoints={form.txnBp} onChangeBasisPoints={(v) => set('txnBp', v)} error={errText(errors.txnBp)} />
        <PercentField label={t('listings:s20a.proc')} basisPoints={form.procBp} onChangeBasisPoints={(v) => set('procBp', v)} error={errText(errors.procBp)} />
      </Pair>
      <Pair>
        <MoneyField label={t('listings:s20a.procFixed')} cents={form.procFixedCents} onChangeCents={(v) => set('procFixedCents', v)} error={errText(errors.procFixedCents)} />
        <MoneyField
          label={t('listings:s20a.renewal')}
          cents={form.renewalCents}
          onChangeCents={(v) => set('renewalCents', v)}
          error={errText(errors.renewalCents)}
          disabled={!form.renewalOn}
        />
      </Pair>
      <ListGroup>{sw('renewalOn', t('listings:s20a.renewalOn'))}</ListGroup>
      <Pair>
        <PercentField label={t('listings:s20a.offsite')} basisPoints={form.offsiteBp} onChangeBasisPoints={(v) => set('offsiteBp', v)} error={errText(errors.offsiteBp)} />
        <MoneyField label={t('listings:s20a.offsiteCap')} cents={form.offsiteCapCents} onChangeCents={(v) => set('offsiteCapCents', v)} error={errText(errors.offsiteCapCents)} />
      </Pair>
      <View style={styles.block}>
        <Txt variant="label">{t('listings:s20a.refundCredits')}</Txt>
        <ListGroup>
          {sw('refundTxn', t('listings:s20a.refundTxn'))}
          {sw('refundProc', t('listings:s20a.refundProc'))}
          {sw('refundOffsite', t('listings:s20a.refundOffsite'))}
        </ListGroup>
      </View>
      {extra}
      <View style={styles.center}>
        <TextButton label={t('listings:s20a.reset')} onPress={onReset} />
      </View>
      <View style={styles.source}>
        <Txt variant="caption" color="inkMuted">
          {t('listings:s20.source')}
        </Txt>
        <TextButton size="sm" label={t('listings:s20.policy')} onPress={() => void openOutsideApp(() => Linking.openURL(ETSY_FEES_POLICY_URL)).catch(() => {})} />
      </View>
    </>
  );
}

/**
 * Save with the recalculation question: `request(form, versionId?)` validates, counts the orders whose fees change and
 * either saves at once (0) or opens "Recalculate N orders?". Render `dialog`.
 */
export function useFeeSave(shopId: number, onSaved: (recalculated: number) => void) {
  const [errors, setErrors] = useState<Errors>({});
  const [ask, setAsk] = useState<null | { form: FeeForm; versionId?: number; count: number; firstDate: string | null }>(null);

  const commit = (form: FeeForm, versionId?: number) => {
    const r = feeActions.save(shopId, form, versionId);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    onSaved(r.value.recalculated);
  };

  const request = (form: FeeForm, versionId?: number) => {
    const e = feeActions.validate(shopId, form, versionId);
    if (Object.keys(e).length) {
      setErrors(e);
      return;
    }
    setErrors({});
    const plan = feeActions.plan(shopId, form, versionId);
    if (plan.count === 0) commit(form, versionId);
    else setAsk({ form, versionId, ...plan });
  };

  const dialog = (
    <ConfirmDialog
      visible={!!ask}
      title={ask ? t('listings:s20a.recalcTitle', { count: ask.count }) : ''}
      body={ask?.firstDate ? t('listings:s20a.recalcBody', { date: formatShortDate(ask.firstDate) }) : undefined}
      confirmLabel={t('listings:s20a.recalc')}
      onCancel={() => setAsk(null)}
      onConfirm={() => {
        const a = ask;
        setAsk(null);
        if (a) commit(a.form, a.versionId);
      }}
    />
  );
  return { errors, setErrors, request, dialog };
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  center: { alignItems: 'center' },
  source: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 2 },
});
