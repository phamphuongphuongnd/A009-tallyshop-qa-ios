import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { FormHeader, ScreenRoot } from '@/features/shops/components/layout';
import { formatMonth, thisMonth } from '@/features/shops/logic/common';
import { t } from '@/i18n';
import { parseId } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { Content, EmptyState, IconPlus, ListGroup, ListRow, Money, Sheet, Txt } from '@/ui';

import { OverheadEditor } from '../components/OverheadEditor';
import { useOverheadMonths } from '../logic/hooks';
import { newOverheadForm, overheadFormOf, type OverheadMonthItem } from '../logic/overheadService';

type Editing = { id?: number; item?: OverheadMonthItem; month: string } | null;

/**
 * S-19 Overheads of one shop by month ("Nov 2026 · $96.00": "Etsy Plus · Charged by Etsy · repeats monthly" ·
 * "Wax & wicks bulk order · One-off"); "Add" / tap a row → S-19a in a bottom sheet (knows the month it was opened
 * from). Empty: "No overheads" + explanation.
 */
export default function OverheadsScreen() {
  const params = useLocalSearchParams<{ shopId?: string }>();
  const sp = useShopAndPeriod();
  const shopId = parseId(params.shopId) ?? sp.shop?.id ?? sp.activeShops[0]?.id ?? null;
  const months = useOverheadMonths(shopId ?? 0);
  const [editing, setEditing] = useState<Editing>(null);
  const [dirty, setDirty] = useState(false);
  const close = () => {
    setEditing(null);
    setDirty(false);
  };
  const sub = (i: OverheadMonthItem) =>
    [
      i.overhead.chargedByEtsy ? t('listings:s19.chargedByEtsyCap') : null,
      i.repeating
        ? t('listings:s19.repeatsMonthly')
        : i.repeatedUntil
          ? t('listings:s19.repeatedUntil', { month: formatMonth(i.repeatedUntil) })
          : t('listings:s19.oneOff'),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <ScreenRoot id="S-19">
      <FormHeader
        title={t('listings:s19.title')}
        onClose={() => router.back()}
        action={shopId !== null ? t('listings:s19.addShort') : undefined}
        onAction={() => setEditing({ month: thisMonth() })}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Content gap={10}>
          {months.length === 0 ? (
            <EmptyState
              icon={IconPlus}
              title={t('listings:s19.emptyTitle')}
              body={t('listings:s19.emptyBody')}
              primary={shopId !== null ? { label: t('listings:s19.add'), onPress: () => setEditing({ month: thisMonth() }) } : undefined}
            />
          ) : (
            months.map((m) => (
              <View key={m.month} style={styles.month}>
                <View style={styles.head} accessibilityRole="header">
                  <Txt variant="headline" style={styles.flex}>
                    {m.label}
                  </Txt>
                  <Money cents={m.totalCents} size="row" tone="plain" />
                </View>
                <ListGroup>
                  {m.items.map((i) => (
                    <ListRow
                      key={`${i.overhead.id}@${m.month}`}
                      title={i.overhead.name}
                      subtitle={sub(i)}
                      value={<Money cents={i.overhead.amountCents} size="row" tone="plain" />}
                      onPress={() => setEditing({ id: i.overhead.id, item: i, month: m.month })}
                      accessibilityHint={t('listings:s19.edit', { name: i.overhead.name })}
                    />
                  ))}
                </ListGroup>
              </View>
            ))
          )}
        </Content>
      </ScrollView>
      <Sheet
        visible={editing !== null && shopId !== null}
        onClose={close}
        dirty={dirty}
        title={editing?.id !== undefined ? t('listings:s19a.title') : t('listings:s19a.newTitle')}
      >
        {editing && shopId !== null ? (
          <OverheadEditor
            key={editing.id ?? 'new'}
            shopId={shopId}
            id={editing.id}
            initial={editing.item ? overheadFormOf(editing.item.overhead) : newOverheadForm(editing.month)}
            viewedMonth={editing.month}
            onDirty={setDirty}
            onDone={close}
          />
        ) : null}
      </Sheet>
    </ScreenRoot>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingBottom: 24 },
  month: { gap: 8, marginTop: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
});
