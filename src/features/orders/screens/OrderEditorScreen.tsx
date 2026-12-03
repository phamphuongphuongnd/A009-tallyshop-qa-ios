import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { IS_IOS } from '@/ui/platform';

import { useLive } from '@/db/useLive';
import { DataBoundary, ScreenFrame } from '@/features/profit/components/bits';
import { t } from '@/i18n';
import { parseId, routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { useTheme } from '@/theme';
import {
  Button,
  Card,
  Content,
  DateField,
  EmptyState,
  IconButton,
  IconClose,
  IconOrders,
  IconPlus,
  IconWarning,
  MoneyField,
  Overline,
  Switch,
  TextButton,
  TextField,
  Txt,
  haptics,
  showSnackbar,
  useDiscardGuard,
} from '@/ui';

import { GUIDE } from '@/features/guide/articles';

import { GuideLink } from '../components/GuideLink';
import { ListingPicker } from '../components/ListingPicker';
import { KeyboardDoneBar, useFocusedFieldInView, useKeyboardShown } from '../components/keyboardBar';
import { LiveSummary } from '../components/LiveSummary';
import { ShopChoice } from '../components/ShopChoice';
import { themeShopColor as toShopColor } from '@/features/shell';
import { centsToInput, parseMoneyInput } from '../format';
import { useOrderForm } from '../hooks';
import { NOTE_MAX, fieldOrder, type ItemDraft, type MoneyField as MoneyKey, type OrderFieldKey } from '../orderForm';

/** S-11 Order editor (new: /orders/new?shopId=, edit: /orders/:id/edit) — product.md §5 S-11, mockup 08-order-editor. */
export default function OrderEditorScreen() {
  return (
    <ScreenFrame id="S-11" bottom>
      <DataBoundary>
        <OrderEditorScreenBody />
      </DataBoundary>
    </ScreenFrame>
  );
}

function OrderEditorScreenBody() {
  const params = useLocalSearchParams<{ id?: string; shopId?: string }>();
  const orderId = parseId(params.id) ?? undefined;
  const shopParam = parseId(params.shopId);
  const form = useOrderForm({ orderId, shopId: shopParam ?? undefined });
  const sp = useShopAndPeriod();
  const { colors } = useTheme();
  const [saved, setSaved] = useState<number | null>(null);
  const [failedCount, setFailedCount] = useState(0);
  const guard = useDiscardGuard(form.dirty && saved === null, t('orders:s11.discardBody'));
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const keyboardUp = useKeyboardShown();
  const focusInView = useFocusedFieldInView(scroll);
  // Block y positions for "scroll to the first error" (written in onLayout, read on Save).
  const [anchors] = useState(() => new Map<string, number>());

  // Leave only after the guard is off (A008 B-47: navigating while it is on asks "Discard changes?" again).
  useEffect(() => {
    if (saved === null) return;
    if (orderId === undefined) {
      router.replace(routes.order(saved));
      showSnackbar({ message: t('orders:s11.saved') });
    } else router.back();
  }, [saved, orderId]);

  const close = () => (router.canGoBack() ? router.back() : router.replace(routes.orders()));

  if (form.missing) {
    return (
      <View style={styles.root}>
        <Header title={t('orders:s11.title')} onClose={close} />
        <EmptyState icon={IconOrders} title={t('orders:s12.notFound')} primary={{ label: t('common:actions.back'), onPress: close }} />
      </View>
    );
  }

  const v = form.values;
  const err = (k: OrderFieldKey) => form.errors[k] ?? null;
  const anchor = (key: string) => (e: LayoutChangeEvent) => anchors.set(key, e.nativeEvent.layout.y);
  // Field → the top-level block it sits in (blocks are direct children of the scroll content; items add their card's y).
  const BLOCK: Partial<Record<string, string>> = {
    etsyOrderId: 'pair-head',
    orderDate: 'pair-head',
    shipping: 'pair-ship',
    salesTax: 'pair-ship',
    shippingDiscount: 'pair-disc',
    coupon: 'pair-disc',
  };
  const yOf = (k: OrderFieldKey): number | undefined => {
    if (k.startsWith('items.')) {
      const items = anchors.get('items');
      const item = anchors.get(`item-${k.split('.')[1]}`);
      return items === undefined ? undefined : items + (item ?? 0);
    }
    return anchors.get(BLOCK[k] ?? k);
  };
  const set = (field: 'etsyOrderId' | 'orderDate' | 'note', value: string) => form.dispatch({ type: 'set', field, value });
  const setMoney = (field: MoneyKey) => (c: number | null) => form.dispatch({ type: 'set', field, value: c === null ? '' : centsToInput(c) });
  const cents = (s: string) => {
    const p = parseMoneyInput(s);
    return p.ok ? p.cents : null;
  };
  const choices = form.listingChoices;
  const shopColor = toShopColor(form.shop?.color);

  const save = () => {
    const r = form.save();
    if (r.ok) {
      haptics.success();
      setSaved(r.orderId);
      return;
    }
    haptics.error();
    setFailedCount(Object.keys(r.errors).length);
    const first = r.firstError ?? fieldOrder(v).find((k) => r.errors[k]);
    if (first) {
      const y = yOf(first);
      if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 24), animated: true });
      const msg = r.errors[first];
      if (msg) AccessibilityInfo.announceForAccessibility(msg);
    }
  };
  const errorCount = Object.keys(form.errors).length;
  const footer = (
    <Content gap={8}>
      <LiveSummary summary={form.summary} />
      <Button label={t('orders:s11.save')} block onPress={save} />
    </Content>
  );

  return (
    <View style={styles.root}>
      {/* B-107: with the keyboard up (Save scrolls with the form) the header carries "Save" — always in sight. */}
      <Header title={t(orderId === undefined ? 'orders:s11.titleNew' : 'orders:s11.title')} onClose={close} onSave={keyboardUp ? save : undefined} />
      <KeyboardAvoidingView style={styles.root} behavior={IS_IOS ? 'padding' : 'height'}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll} onScroll={focusInView.onScroll} scrollEventThrottle={32}>
          <Content gap={14}>
            {failedCount > 0 && errorCount > 0 ? (
              <Card variant="bad">
                <View style={styles.banner}>
                  <IconWarning color={colors.loss} size={20} />
                  <Txt style={styles.grow}>{t('orders:s11.fixFields', { count: errorCount })}</Txt>
                </View>
              </Card>
            ) : null}

            {form.showShopField && orderId === undefined ? (
              <View onLayout={anchor('shopId')}>
                <ShopChoice shops={form.shopChoices} value={v.shopId} error={err('shopId')} onChange={(id) => form.dispatch({ type: 'setShop', shopId: id, optedOut: !!sp.shops.find((s) => s.id === id)?.offsiteOptedOut })} />
              </View>
            ) : null}

            <Pair onLayout={anchor('pair-head')}>
              <View style={styles.half}>
                <TextField
                  label={t('orders:s11.fields.etsyOrderId')}
                  optional
                  value={v.etsyOrderId}
                  onChangeText={(s) => set('etsyOrderId', s.replace(/[^\d#]/g, ''))}
                  onBlur={() => form.blur('etsyOrderId')}
                  keyboardType="number-pad"
                  inputMode="numeric"
                  error={err('etsyOrderId')}
                />
                {form.errors.etsyOrderId && form.duplicateOrderId !== undefined ? (
                  <TextButton label={t('orders:s11.errors.openIt')} onPress={() => router.push(routes.order(form.duplicateOrderId as number))} />
                ) : null}
              </View>
              <View style={styles.half}>
                <DateField
                  label={t('orders:s11.fields.orderDate')}
                  value={v.orderDate || null}
                  max={sp.today}
                  error={err('orderDate')}
                  onChange={(d) => {
                    set('orderDate', d ?? '');
                    form.blur('orderDate');
                  }}
                />
              </View>
            </Pair>

            <View onLayout={anchor('items')} style={styles.items}>
              <Overline>{t('orders:s11.fields.items')}</Overline>
              {err('items') ? (
                <Card variant="bad">
                  <View style={styles.banner}>
                    <IconWarning color={colors.loss} size={18} />
                    <Txt color="loss" style={styles.grow} accessibilityLiveRegion="polite">
                      {err('items')}
                    </Txt>
                  </View>
                </Card>
              ) : null}
              {v.shopId === null ? null : (
                v.items.map((it) => (
                  <View key={it.key} onLayout={anchor(`item-${it.key}`)}>
                    <ItemCard
                      item={it}
                      canRemove={v.items.length > 1}
                      shopId={v.shopId as number}
                      shopColor={shopColor}
                      form={form}
                      choices={choices}
                    />
                  </View>
                ))
              )}
              {v.shopId !== null ? <Button label={t('orders:s11.fields.addItem')} variant="text" icon={IconPlus} onPress={() => form.dispatch({ type: 'addItem' })} /> : null}
            </View>

            <Pair onLayout={anchor('pair-ship')}>
              <View style={styles.half}>
                <MoneyField label={t('orders:s11.fields.shipping')} cents={cents(v.shipping)} onChangeCents={setMoney('shipping')} onBlur={() => form.blur('shipping')} error={err('shipping')} />
              </View>
              <View style={styles.half}>
                <MoneyField label={t('orders:s11.fields.salesTax')} cents={cents(v.salesTax)} onChangeCents={setMoney('salesTax')} onBlur={() => form.blur('salesTax')} error={err('salesTax')} />
              </View>
            </Pair>
            <Txt variant="caption" color="inkMuted">
              {t('orders:s11.fields.salesTaxHelp')}
            </Txt>
            <Pair onLayout={anchor('pair-disc')}>
              <View style={styles.half}>
                <MoneyField
                  label={t('orders:s11.fields.shippingDiscount')}
                  optional
                  cents={cents(v.shippingDiscount)}
                  onChangeCents={setMoney('shippingDiscount')}
                  onBlur={() => form.blur('shippingDiscount')}
                  error={err('shippingDiscount')}
                />
              </View>
              <View style={styles.half}>
                <MoneyField label={t('orders:s11.fields.coupon')} optional cents={cents(v.coupon)} onChangeCents={setMoney('coupon')} onBlur={() => form.blur('coupon')} error={err('coupon')} />
              </View>
            </Pair>
            <View onLayout={anchor('giftWrap')}>
              <MoneyField label={t('orders:s11.fields.giftWrap')} optional cents={cents(v.giftWrap)} onChangeCents={setMoney('giftWrap')} onBlur={() => form.blur('giftWrap')} error={err('giftWrap')} />
            </View>

            <SwitchCard
              title={t('orders:s11.fields.offsite')}
              help={form.offsiteDisabled ? t('orders:s11.fields.offsiteOptedOut') : t('orders:s11.fields.offsiteHelp')}
              value={v.offsite}
              disabled={form.offsiteDisabled}
              onChange={(on) => form.dispatch({ type: 'setOffsite', value: on, optedOut: form.offsiteDisabled })}
            />
            <GuideLink slug={GUIDE.offsiteAds} />

            <View onLayout={anchor('labelCost')}>
              <MoneyField
                label={t('orders:s11.fields.label')}
                optional
                cents={cents(v.labelCost)}
                onChangeCents={setMoney('labelCost')}
                onBlur={() => form.blur('labelCost')}
                placeholder={form.summary?.labelPlaceholder}
                error={err('labelCost')}
              />
            </View>
            <SwitchCard title={t('orders:s11.fields.labelOnEtsy')} value={v.labelOnEtsy} onChange={(on) => form.dispatch({ type: 'set', field: 'labelOnEtsy', value: on })} />

            <View onLayout={anchor('note')}>
              <TextField
                label={t('orders:s11.fields.note')}
                optional
                multiline
                value={v.note}
                maxLength={NOTE_MAX + 50}
                onChangeText={(s) => set('note', s)}
                onBlur={() => form.blur('note')}
                help={t('orders:s11.noteCount', { count: v.note.trim().length, max: NOTE_MAX })}
                error={err('note')}
              />
            </View>
          </Content>
          {keyboardUp ? <View style={styles.inlineFooter}>{footer}</View> : null}
        </ScrollView>
        {/* B-102: with the keyboard up the summary + Save scroll with the form; the keyboard gets a Done bar (iOS). */}
        {keyboardUp ? (
          <KeyboardDoneBar />
        ) : (
          <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>{footer}</View>
        )}
      </KeyboardAvoidingView>
      {guard}
    </View>
  );
}

function Header({ title, onClose, onSave }: { title: string; onClose: () => void; onSave?: () => void }) {
  return (
    <View style={styles.header}>
      <IconButton icon={IconClose} accessibilityLabel={t('common:actions.close')} onPress={onClose} />
      <Txt variant="title" accessibilityRole="header" style={styles.grow}>
        {title}
      </Txt>
      {onSave ? <TextButton label={t('common:actions.save')} onPress={onSave} /> : null}
    </View>
  );
}

/** Two fields side by side; they wrap under each other when narrow or with large text. */
function Pair({ children, onLayout }: { children: ReactNode; onLayout?: (e: LayoutChangeEvent) => void }) {
  return (
    <View style={styles.pair} onLayout={onLayout}>
      {children}
    </View>
  );
}

function SwitchCard({ title, help, value, disabled, onChange }: { title: string; help?: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <Card>
      <View style={styles.switchRow}>
        <View style={styles.grow}>
          <Txt variant="headline" color={disabled ? 'inkMuted' : 'ink'}>
            {title}
          </Txt>
          {help ? (
            <Txt variant="caption" color="inkMuted">
              {help}
            </Txt>
          ) : null}
        </View>
        <Switch value={value} onValueChange={onChange} accessibilityLabel={title} disabled={disabled} />
      </View>
    </Card>
  );
}

function ItemCard({
  item,
  canRemove,
  shopId,
  shopColor,
  form,
  choices,
}: {
  item: ItemDraft;
  canRemove: boolean;
  shopId: number;
  shopColor: ReturnType<typeof toShopColor>;
  form: ReturnType<typeof useOrderForm>;
  choices: ReturnType<ReturnType<typeof useOrderForm>['listings']>;
}) {
  'use no memo';
  const { colors, radius } = useTheme();
  const k = item.key;
  const e = (f: 'listingId' | 'qty' | 'unitPrice' | 'itemDiscount') => form.errors[`items.${k}.${f}`] ?? null;
  const blur = (f: 'listingId' | 'qty' | 'unitPrice' | 'itemDiscount') => () => form.blur(`items.${k}.${f}`);
  const chosen = choices.find((c) => c.id === item.listingId) ?? null;
  // Asked again only when the listing / chosen variation (or the variations table) changes, not per keystroke.
  const variations = useLive(
    () => (item.listingId === null ? [] : form.variations(item.listingId, item.variationId)),
    [item.listingId, item.variationId],
    ['variations'],
  );
  const money = (s: string) => {
    const p = parseMoneyInput(s);
    return p.ok ? p.cents : null;
  };
  return (
    <Card>
      <View style={styles.itemBody}>
        <ListingPicker
          label={t('orders:s11.fields.listing')}
          value={chosen}
          choices={(q) => form.listings(q)}
          shopId={shopId}
          shopColor={shopColor}
          error={e('listingId')}
          onChange={(l) => {
            form.dispatch({ type: 'chooseListing', key: k, listingId: l.id, priceCents: l.priceCents });
            form.blur(`items.${k}.listingId`);
          }}
        />
        {variations.length > 0 ? (
          <View style={styles.vars} accessibilityRole="radiogroup" accessibilityLabel={t('orders:s11.fields.variation')}>
            {variations.map((x) => {
              const on = x.id === item.variationId;
              return (
                <Pressable
                  key={x.id}
                  onPress={() => form.dispatch({ type: 'chooseVariation', key: k, variationId: on ? null : x.id })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={styles.varFrame}
                >
                  <View style={[styles.varChip, { borderRadius: radius.pill, borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primarySoft : colors.surface }]}>
                    <Txt variant="label" color={on ? 'primary' : 'ink'}>
                      {x.name}
                    </Txt>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <View style={styles.pair}>
          <View style={styles.qty}>
            <TextField
              label={t('orders:s11.fields.qty')}
              value={item.qty}
              onChangeText={(s) => form.dispatch({ type: 'setItem', key: k, field: 'qty', value: s.replace(/\D/g, '').slice(0, 4) })}
              onBlur={blur('qty')}
              keyboardType="number-pad"
              inputMode="numeric"
              error={e('qty')}
            />
          </View>
          <View style={styles.third}>
            <MoneyField
              label={t('orders:s11.fields.unitPrice')}
              cents={money(item.unitPrice)}
              onChangeCents={(c) => form.dispatch({ type: 'setItem', key: k, field: 'unitPrice', value: c === null ? '' : centsToInput(c) })}
              onBlur={blur('unitPrice')}
              error={e('unitPrice')}
            />
          </View>
          <View style={styles.third}>
            <MoneyField
              label={t('orders:s11.fields.itemDiscount')}
              optional
              cents={money(item.itemDiscount)}
              onChangeCents={(c) => form.dispatch({ type: 'setItem', key: k, field: 'itemDiscount', value: c === null ? '' : centsToInput(c) })}
              onBlur={blur('itemDiscount')}
              error={e('itemDiscount')}
            />
          </View>
        </View>
        {canRemove ? <TextButton label={t('orders:s11.fields.removeItem')} tone="loss" size="sm" onPress={() => form.dispatch({ type: 'removeItem', key: k })} /> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4, paddingRight: 16, minHeight: 52 },
  grow: { flex: 1, minWidth: 0 },
  scroll: { paddingTop: 4, paddingBottom: 24 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  half: { flexGrow: 1, flexBasis: 150, gap: 2 },
  third: { flexGrow: 1, flexBasis: 110 },
  qty: { flexGrow: 0, flexBasis: 76, minWidth: 76 },
  items: { gap: 10 },
  itemBody: { gap: 12 },
  vars: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  varFrame: { minHeight: 48, justifyContent: 'center' },
  varChip: { borderWidth: 1, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footer: { borderTopWidth: 1, paddingTop: 8, paddingBottom: 8 },
  inlineFooter: { paddingTop: 20 },
});
