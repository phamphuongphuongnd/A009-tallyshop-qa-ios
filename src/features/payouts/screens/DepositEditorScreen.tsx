/**
 * S-18 Deposit editor (native formSheet route): `/payouts/deposits/new?shopId=` or `/payouts/deposits/[id]`.
 * Save checks > $0 and the same day + amount question; Delete closes the sheet and offers Undo (§5.0). Leaving with
 * changes asks "Discard changes?" (`useDiscardGuard`).
 */
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { db } from '@/db/client';
import { t } from '@/i18n';
import { themeShopColor } from '@/features/shell';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { SheetSurface, Txt, showSnackbar, useDiscardGuard } from '@/ui';

import { DepositForm, parseId, type DepositFormValues } from '../components/DepositForm';
import { removeDeposit, restoreDeposit, saveDeposit } from '../depositService';
import { useDeposit } from '../useDeposit';

export default function DepositEditorScreen() {
  'use no memo';
  const params = useLocalSearchParams<{ id?: string; shopId?: string }>();
  const id = parseId(params.id) as number | null;
  const paramShop = parseId(params.shopId) as number | null;
  const sp = useShopAndPeriod();
  const deposit = useDeposit(id);
  const insets = useSafeAreaInsets();
  const [dirty, setDirty] = useState(false);
  const [done, setDone] = useState(false);
  const guard = useDiscardGuard(dirty && !done);

  // Close once the guard is off (saved / deleted), so the discard question never shows for our own close.
  useEffect(() => {
    if (done) router.back();
  }, [done]);

  const close = () => router.back();
  const editing = id !== null;
  // Deleted elsewhere (or a stale link): say so, nothing to edit.
  if (editing && !deposit && !done) {
    return (
      <SheetSurface title={t('payouts:s18.title')} onCancel={close}>
        <Txt color="inkMuted" style={styles.missing}>
          {t('payouts:s18.notFound')}
        </Txt>
      </SheetSurface>
    );
  }

  const defaultShop = paramShop ?? (sp.isAll ? (sp.activeShops.length === 1 ? sp.activeShops[0].id : null) : (sp.shop?.id ?? null));
  const initial: DepositFormValues = deposit
    ? { shopId: deposit.shopId, depositDate: deposit.depositDate, amountCents: deposit.amountCents, note: deposit.note ?? '' }
    : { shopId: defaultShop, depositDate: sp.today, amountCents: null, note: '' };

  return (
    <KeyboardAvoidingView id="S-18" behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <SheetSurface title={t('payouts:s18.title')} onCancel={close}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { paddingBottom: insets.bottom }]}>
          <DepositForm
            key={deposit ? `d${deposit.id}` : 'new'}
            initial={initial}
            editing={editing}
            shops={sp.activeShops.map((s) => ({ id: s.id, name: s.name, color: themeShopColor(s.color) }))}
            onDirtyChange={setDirty}
            onSave={(v, allowDuplicate) => {
              const r = saveDeposit(
                db,
                { shopId: v.shopId, depositDate: v.depositDate, amountCents: v.amountCents ?? 0, note: v.note },
                { id: id ?? undefined, allowDuplicate, today: sp.today },
              );
              if (r.kind === 'saved') setDone(true);
              return r;
            }}
            onDelete={
              id === null
                ? undefined
                : () => {
                    const removed = removeDeposit(db, id);
                    setDone(true);
                    if (removed) {
                      showSnackbar({ message: t('payouts:s18.deleted'), actionLabel: t('common:actions.undo'), onAction: () => restoreDeposit(db, removed) });
                    }
                  }
            }
          />
        </ScrollView>
      </SheetSurface>
      {guard}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  body: { paddingTop: 4, gap: 14 },
  missing: { paddingVertical: 16 },
});
