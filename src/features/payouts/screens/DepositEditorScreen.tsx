/**
 * S-18 Deposit editor (native formSheet route): `/payouts/deposits/new?shopId=` or `/payouts/deposits/[id]`.
 * Save checks > $0 and the same day + amount question; Delete closes the sheet and offers Undo (§5.0). Leaving with
 * changes asks "Discard changes?". Built on `SheetRoute` (B-107): the sheet shrinks to its height at any text size and
 * Save sits in the header next to Cancel ("Add another" after the duplicate question).
 */
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { db } from '@/db/client';
import { t } from '@/i18n';
import { themeShopColor } from '@/features/shell';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { SheetRoute, Txt, showSnackbar, useSoftSheetGuard } from '@/ui';
import { IS_ANDROID } from '@/ui/platform';

import { DepositForm, parseId, type DepositFormValues } from '../components/DepositForm';
import { armDepositDraft, depositDraftKey, keepDepositDraft, takeDepositDraft } from '../depositDraft';
import { removeDeposit, restoreDeposit, saveDeposit } from '../depositService';
import { useDeposit } from '../useDeposit';

export default function DepositEditorScreen() {
  'use no memo';
  const params = useLocalSearchParams<{ id?: string; shopId?: string }>();
  const id = parseId(params.id) as number | null;
  const paramShop = parseId(params.shopId) as number | null;
  const sp = useShopAndPeriod();
  const deposit = useDeposit(id);
  const draftKey = depositDraftKey(id);
  // B-45 (Android): changes of a sheet that was swiped away come back through "Restore".
  const [draft] = useState(() => takeDepositDraft(draftKey));
  const [dirty, setDirty] = useState(draft !== null);
  const [done, setDone] = useState(false);
  const values = useRef<DepositFormValues | null>(draft);
  const [duplicate, setDuplicate] = useState(false);
  const submit = useRef<(() => void) | null>(null);

  // Close once the guard is off (saved / deleted), so the discard question never shows for our own close.
  useEffect(() => {
    if (done) router.back();
  }, [done]);

  const close = () => router.back();
  // Android's native sheet can't be stopped from closing on a swipe: nothing is prevented there (so no half-removed
  // route), the guard asks for Cancel / BACK and a swipe keeps a draft (src/ui/softSheetGuard.tsx).
  const soft = useSoftSheetGuard({
    enabled: IS_ANDROID,
    dirty,
    released: done,
    close,
    onLost: () => {
      if (!values.current) return;
      keepDepositDraft(draftKey, values.current);
      showSnackbar({
        message: t('payouts:s18.draftLost'),
        actionLabel: t('payouts:s18.draftRestore'),
        duration: 8000,
        onAction: () => {
          armDepositDraft();
          router.push(id === null ? routes.depositNew({ shopId: values.current?.shopId ?? paramShop ?? undefined }) : routes.depositEdit(id));
        },
      });
    },
  });
  const editing = id !== null;
  // Deleted elsewhere (or a stale link): say so, nothing to edit.
  if (editing && !deposit && !done) {
    return (
      <SheetRoute id="S-18" title={t('payouts:s18.title')} onCancel={close}>
        <Txt color="inkMuted" style={styles.missing}>
          {t('payouts:s18.notFound')}
        </Txt>
      </SheetRoute>
    );
  }

  const defaultShop = paramShop ?? (sp.isAll ? (sp.activeShops.length === 1 ? sp.activeShops[0].id : null) : (sp.shop?.id ?? null));
  const initial: DepositFormValues = deposit
    ? { shopId: deposit.shopId, depositDate: deposit.depositDate, amountCents: deposit.amountCents, note: deposit.note ?? '' }
    : { shopId: defaultShop, depositDate: sp.today, amountCents: null, note: '' };

  return (
    <SheetRoute
      id="S-18"
      title={t('payouts:s18.title')}
      onCancel={soft.requestClose}
      primary={{ label: duplicate ? t('payouts:s18.addAnother') : t('payouts:s18.save'), onPress: () => submit.current?.() }}
      dirty={IS_ANDROID ? undefined : dirty}
      guard={{ sticky: true, released: done }}
      overlay={soft.node}
    >
          <DepositForm
            key={deposit ? `d${deposit.id}` : 'new'}
            initial={initial}
            editing={editing}
            shops={sp.activeShops.map((s) => ({ id: s.id, name: s.name, color: themeShopColor(s.color) }))}
            onDirtyChange={setDirty}
            draft={draft}
            onValuesChange={(v) => {
              values.current = v;
            }}
            submitRef={submit}
            onDuplicateChange={setDuplicate}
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
    </SheetRoute>
  );
}

const styles = StyleSheet.create({
  missing: { paddingVertical: 16 },
});
