import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { DataBoundary, ScreenFrame } from '@/features/profit/components/bits';
import { t } from '@/i18n';
import { parseId, routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import {
  Button,
  ConfirmDialog,
  Content,
  EmptyState,
  EstTag,
  IconOrders,
  IconRefund,
  ListGroup,
  ListingThumb,
  Money,
  NavBar,
  StatusChip,
  Txt,
  formatMoney,
  showSnackbar,
  type ChipKind,
} from '@/ui';

import { themeShopColor as toShopColor } from '@/features/shell';
import { useOrderDetail } from '../hooks';
import { deleteConfirmTitle, type MoneyLine, type OrderDetail } from '../orderDetail';

const CHIP: Partial<Record<string, ChipKind>> = { offsite: 'offsite', refunded: 'refunded', paidOut: 'paidOut', partly: 'partlyPaidOut', held: 'held' };
const COSTS = new Set(['transaction', 'processing', 'renewal', 'offsite', 'label', 'unitCost']);

/** S-12 Order detail — product.md §5 S-12, mockup 07-orders (2nd phone). */
export default function OrderDetailScreen() {
  return (
    <ScreenFrame id="S-12" bottom>
      <DataBoundary>
        <OrderDetailScreenBody />
      </DataBoundary>
    </ScreenFrame>
  );
}

function OrderDetailScreenBody() {
  'use no memo';
  const id = parseId(useLocalSearchParams<{ id: string }>().id);
  const { detail, deleteOrder, removeRefund } = useOrderDetail(id ?? -1);
  const back = () => (router.canGoBack() ? router.back() : router.replace(routes.orders()));

  if (!detail) {
    return (
      <View style={styles.root}>
        <NavBar title={t('orders:s12.title')} onBack={back} />
        <EmptyState icon={IconOrders} title={t('orders:s12.notFound')} primary={{ label: t('common:actions.back'), onPress: back }} />
      </View>
    );
  }
  return <Detail detail={detail} back={back} deleteOrder={deleteOrder} removeRefund={removeRefund} />;
}

function Detail({
  detail,
  back,
  deleteOrder,
  removeRefund,
}: {
  detail: OrderDetail;
  back: () => void;
  deleteOrder: ReturnType<typeof useOrderDetail>['deleteOrder'];
  removeRefund: ReturnType<typeof useOrderDetail>['removeRefund'];
}) {
  'use no memo';
  const sp = useShopAndPeriod();
  const [confirm, setConfirm] = useState<null | 'delete' | 'removeRefund'>(null);
  const shopColor = toShopColor(sp.shops.find((s) => s.id === detail.shopId)?.color);
  const refundCents = -(detail.money.find((m) => m.key === 'refund')?.cents ?? 0);

  return (
    <View style={styles.root}>
      <NavBar title={t('orders:s12.title')} onBack={back} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Content gap={12}>
          <View style={styles.head}>
            <Txt variant="display" accessibilityRole="header">
              {detail.heading}
            </Txt>
            <Txt variant="caption" color="inkMuted">
              {`${detail.shopName} · ${detail.source}`}
            </Txt>
            <View style={styles.chips}>
              {detail.chips.map((c) => {
                const kind = CHIP[c.key];
                return kind ? <StatusChip key={c.key} kind={kind} cents={c.key === 'refunded' ? refundCents : undefined} /> : null;
              })}
            </View>
          </View>

          <ListGroup>
            {detail.items.map((it, i) => (
              <View key={i} style={styles.item} accessible accessibilityLabel={[it.listingName, it.variationName, it.qtyPrice, it.discount].filter(Boolean).join(', ')}>
                <ListingThumb name={it.listingName} shopColor={shopColor} size={40} />
                <View style={styles.grow}>
                  <Txt variant="headline" numberOfLines={2}>
                    {it.listingName}
                  </Txt>
                  <Txt variant="caption" color="inkMuted">
                    {[it.variationName, it.qtyPrice, it.discount].filter(Boolean).join(' · ')}
                  </Txt>
                </View>
              </View>
            ))}
          </ListGroup>

          <ListGroup>
            {detail.money.map((m) => (
              <MoneyRow key={m.key} line={m} />
            ))}
          </ListGroup>

          <View style={styles.buttons}>
            <Button label={t('orders:s12.actions.edit')} variant="secondary" style={styles.btn} onPress={() => router.push(routes.orderEdit(detail.orderId))} />
            <Button
              label={t(detail.hasRefund ? 'orders:s12.actions.editRefund' : 'orders:s12.actions.refund')}
              variant="secondary"
              icon={IconRefund}
              style={styles.btn}
              onPress={() => router.push(routes.refund(detail.orderId))}
            />
          </View>
          {detail.hasRefund ? <Button label={t('orders:s12.actions.removeRefund')} variant="destructiveText" block onPress={() => setConfirm('removeRefund')} /> : null}
          <Button label={t('orders:s12.actions.delete')} variant="destructiveText" block onPress={() => setConfirm('delete')} />
        </Content>
      </ScrollView>

      <ConfirmDialog
        visible={confirm === 'delete'}
        title={deleteConfirmTitle(detail.etsyOrderId)}
        body={t('orders:s12.deleteBody')}
        confirmLabel={t('orders:s12.actions.delete')}
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          const u = deleteOrder();
          back();
          if (u) showSnackbar({ message: t('orders:s12.deleted'), actionLabel: t('orders:s12.undo'), onAction: u.undo });
        }}
      />
      <ConfirmDialog
        visible={confirm === 'removeRefund'}
        title={t('orders:s12.removeRefundTitle')}
        confirmLabel={t('orders:s12.actions.removeRefund')}
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          const u = removeRefund();
          if (u) showSnackbar({ message: t('orders:s12.refundRemoved'), actionLabel: t('orders:s12.undo'), onAction: u.undo });
        }}
      />
    </View>
  );
}

/** One money row: costs as "−$3.38", credits "+$2.52" (profit colour), totals bold; notes "est." / "from Etsy" / "not yours". */
function MoneyRow({ line }: { line: MoneyLine }) {
  const est = line.note === t('orders:s12.money.est');
  const shown = COSTS.has(line.key) ? -line.cents : line.cents;
  const text = line.key === 'feeCredits' ? `+${formatMoney(line.cents)}` : formatMoney(shown);
  return (
    <View style={styles.kv} accessible accessibilityLabel={[line.label, line.note, text].filter(Boolean).join(', ')}>
      <View style={styles.kvLabel}>
        <Txt variant={line.total ? 'headline' : 'body'} color={line.muted ? 'inkMuted' : 'ink'} weight={line.total ? 600 : undefined}>
          {line.label}
        </Txt>
        {est ? (
          <EstTag />
        ) : line.note ? (
          <Txt variant="caption" color="inkMuted">
            {`· ${line.note}`}
          </Txt>
        ) : null}
      </View>
      {line.total ? (
        <Money cents={line.cents} tone="profit" size="net" />
      ) : (
        <Txt tabular numberOfLines={1} color={line.key === 'feeCredits' ? 'profit' : line.muted ? 'inkMuted' : 'ink'}>
          {text}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingBottom: 32 },
  head: { gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  grow: { flex: 1, minWidth: 0 },
  kv: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingVertical: 12, paddingHorizontal: 14, minHeight: 48 },
  kvLabel: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, flexShrink: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  btn: { flexGrow: 1, flexBasis: 140 },
});
