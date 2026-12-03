import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { IS_IOS } from '@/ui/platform';

import { GUIDE } from '@/features/guide/articles';
import { GuideLink } from '@/features/orders/components/GuideLink';
import { centsToInput, parseMoneyInput } from '@/features/orders/format';
import { DataBoundary, ScreenFrame } from '@/features/profit/components/bits';
import { t } from '@/i18n';
import { parseId, routes } from '@/routes';
import { todayIso } from '@/state';
import { router } from '@/services/router';
import { Button, Card, Content, DateField, EmptyState, IconButton, IconClose, IconRefund, MoneyField, SegmentedControl, Switch, TextButton, Txt, formatMoney, haptics, useDiscardGuard } from '@/ui';

import { useRefundForm } from '../hooks';
import type { RefundMode } from '../refundForm';

/** S-13 Refund (full-screen modal route /orders/:id/refund — long form + keyboard, A008 B-48) — product.md §5 S-13, mockup 07-orders (3rd phone). */
export default function RefundScreen() {
  return (
    <ScreenFrame id="S-13" bottom>
      <DataBoundary>
        <RefundScreenBody />
      </DataBoundary>
    </ScreenFrame>
  );
}

function RefundScreenBody() {
  'use no memo';
  const orderId = parseId(useLocalSearchParams<{ id: string }>().id) ?? -1;
  const f = useRefundForm({ orderId });
  const [saved, setSaved] = useState(false);
  const guard = useDiscardGuard(f.dirty && !saved);
  const close = () => (router.canGoBack() ? router.back() : router.replace(routes.order(orderId)));

  useEffect(() => {
    if (saved) router.back();
  }, [saved]);

  if (!f.sheet) {
    return (
      <View style={styles.root}>
        <Header title={t('orders:s13.title')} onClose={close} />
        <EmptyState icon={IconRefund} title={t('orders:s12.notFound')} primary={{ label: t('common:actions.close'), onPress: close }} />
      </View>
    );
  }
  const v = f.values;
  const sheet = f.sheet;
  const money = (s: string) => {
    const p = parseMoneyInput(s);
    return p.ok ? p.cents : null;
  };
  const save = () => {
    const r = f.save();
    if (r.ok) {
      haptics.success();
      setSaved(true);
      return;
    }
    haptics.error();
    const first = 'firstError' in r && r.firstError ? r.errors[r.firstError] : undefined;
    if (first) AccessibilityInfo.announceForAccessibility(first);
  };

  return (
    <View style={styles.root}>
      <Header
        title={sheet.etsyOrderId ? t('orders:s13.titleNumber', { number: sheet.etsyOrderId }) : t('orders:s13.title')}
        onClose={close}
        onSave={save}
      />
      <KeyboardAvoidingView style={styles.root} behavior={IS_IOS ? 'padding' : 'height'}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          <Content gap={14}>
            <SegmentedControl<RefundMode>
              accessibilityLabel={t('orders:s13.title')}
              segments={[
                { value: 'full', label: t('orders:s13.full') },
                { value: 'partial', label: t('orders:s13.partial') },
              ]}
              value={v.mode}
              onChange={(mode) => {
                haptics.tick();
                f.dispatch({ type: 'setMode', mode });
              }}
            />

            {v.mode === 'partial' ? (
              <MoneyField
                label={t('orders:s13.amount')}
                cents={money(v.amount)}
                onChangeCents={(c) => f.dispatch({ type: 'set', field: 'amount', value: c === null ? '' : centsToInput(c) })}
                onBlur={() => f.blur('amount')}
                help={t('orders:s13.amountHelp', { amount: formatMoney(sheet.revenueCents) })}
                error={f.errors.amount ?? null}
              />
            ) : (
              <Txt color="inkMuted">{t('orders:s13.fullAmount', { amount: formatMoney(sheet.revenueCents) })}</Txt>
            )}

            <View style={styles.pair}>
              <View style={styles.half}>
                <DateField
                  label={t('orders:s13.refundDate')}
                  value={v.refundDate || null}
                  min={sheet.orderDate}
                  max={todayIso()}
                  error={f.errors.refundDate ?? null}
                  onChange={(d) => {
                    f.dispatch({ type: 'set', field: 'refundDate', value: d ?? '' });
                    f.blur('refundDate');
                  }}
                />
              </View>
              <View style={styles.half}>
                <MoneyField
                  label={t('orders:s13.returnLabel')}
                  optional
                  cents={money(v.returnLabel)}
                  onChangeCents={(c) => f.dispatch({ type: 'set', field: 'returnLabel', value: c === null ? '' : centsToInput(c) })}
                  onBlur={() => f.blur('returnLabel')}
                  error={f.errors.returnLabel ?? null}
                />
              </View>
            </View>

            <SwitchRow
              title={t('orders:s13.restockable')}
              help={t('orders:s13.restockableHelp')}
              value={v.restockable}
              disabled={f.restockableDisabled}
              onChange={(on) => f.dispatch({ type: 'setRestockable', value: on })}
            />
            <SwitchRow title={t('orders:s13.returnLabelOnEtsy')} value={v.returnLabelOnEtsy} onChange={(on) => f.dispatch({ type: 'setReturnLabelOnEtsy', value: on })} />

            {f.preview ? (
              <Card variant="tight">
                <View style={styles.preview} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${f.preview.creditsLine} ${f.preview.profitLine}`}>
                  <Txt variant="caption" color="inkMuted">
                    {f.preview.creditsLine}
                  </Txt>
                  <Txt variant="body">{f.preview.profitLine}</Txt>
                </View>
              </Card>
            ) : null}

            <Button label={t('orders:s13.save')} block onPress={save} />
            <Txt variant="caption" color="inkMuted" align="center">
              {t('orders:s13.note')}
            </Txt>
            <GuideLink slug={GUIDE.refunds} />
          </Content>
        </ScrollView>
      </KeyboardAvoidingView>
      {guard}
    </View>
  );
}

/** X (close, asks "Discard changes?" when dirty) · title · "Save" (same as the button at the end of the form). */
function Header({ title, onClose, onSave }: { title: string; onClose: () => void; onSave?: () => void }) {
  return (
    <View style={styles.head}>
      <IconButton icon={IconClose} accessibilityLabel={t('common:actions.close')} onPress={onClose} />
      <Txt variant="title" accessibilityRole="header" style={styles.grow} numberOfLines={2}>
        {title}
      </Txt>
      {onSave ? <TextButton label={t('common:actions.save')} onPress={onSave} /> : null}
    </View>
  );
}

function SwitchRow({ title, help, value, disabled, onChange }: { title: string; help?: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.grow}>
        <Txt color={disabled ? 'inkMuted' : 'ink'}>{title}</Txt>
        {help ? (
          <Txt variant="caption" color="inkMuted">
            {help}
          </Txt>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={title} disabled={disabled} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingTop: 4, paddingBottom: 24 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4, paddingRight: 8, minHeight: 52 },
  grow: { flex: 1, minWidth: 0 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexGrow: 1, flexBasis: 150 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  preview: { gap: 6 },
});
