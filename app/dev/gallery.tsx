import { Redirect } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { font, useTheme, type ThemePreference } from '@/theme';
import { setThemePreference, useThemePreference } from '@/theme/preference';
import * as UI from '@/ui';
import * as Icons from '@/ui/icons';
import {
  AppHeader,
  AppMark,
  Button,
  Card,
  ConfirmDialog,
  Content,
  DateField,
  DateRangeField,
  Delta,
  DialogCard,
  EmptyState,
  ErrorCard,
  Fab,
  Footer,
  IconImport,
  IconOrders,
  IconPlus,
  KeyValue,
  ListGroup,
  ListingCard,
  ListRow,
  LockScreen,
  Money,
  MoneyField,
  MonthField,
  NavBar,
  Overline,
  PercentField,
  ReminderCard,
  RoasBar,
  SectionHeader,
  SegmentedControl,
  Sheet,
  SheetSurface,
  showSnackbar,
  SkeletonCard,
  SnackbarView,
  StatGrid,
  StatTile,
  StatusChip,
  SuccessCard,
  Switch,
  TabBarPreview,
  TextField,
  Txt,
  Waterfall,
  type ButtonState,
  type ChipKind,
} from '@/ui';

/**
 * UI kit gallery (1D) — every component in the current app theme with the product.md §8 sample shops (Willow & Wick,
 * Second Bloom Vintage, Nov 2026). The appearance switch at the top sets the stored app preference, so status bar,
 * navigation bar and sheet windows follow it too (check `apr=`). Dev builds only; release redirects to Overview.
 * Sample text below is dev-only data, not UI copy.
 */
export default function Gallery() {
  if (!__DEV__) return <Redirect href={routes.overview()} />;
  return <GalleryBody />;
}

const LISTING_STATUS: ChipKind[] = ['profitable', 'belowBreakEven', 'losingMoney', 'noSales', 'noAds', 'losesBeforeAds'];
const ORDER_STATUS: ChipKind[] = ['offsite', 'refunded', 'estLabel', 'paidOut', 'partlyPaidOut', 'held'];
const STATES: ButtonState[] = ['default', 'pressed', 'focused', 'disabled', 'loading'];
/**
 * Every icon of src/ui/icons (lucide set of the mockup + IconLoss). B-31: read from the icons module, not `@/ui` —
 * `/^Icon/` over the whole kit also matched the IconButton component (needs an `icon` prop) and crashed the gallery.
 */
const GALLERY_ICONS = Object.entries(Icons).filter(([k]) => /^Icon[A-Z]/.test(k)) as [string, UI.IconComponent][];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Overline>{title}</Overline>
      {children}
    </View>
  );
}

function GalleryBody() {
  const { colors } = useTheme();
  const pref = useThemePreference();
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [amount, setAmount] = useState<number | null>(12000);
  const [unitCost, setUnitCost] = useState<number | null>(1150);
  const [refund, setRefund] = useState<number | null>(6000);
  const [fee, setFee] = useState<number | null>(650);
  const [offsite, setOffsite] = useState<'15' | '12' | 'out'>('15');
  const [sw, setSw] = useState(true);
  const [date, setDate] = useState<string | null>('2026-11-24');
  const [since, setSince] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>('2026-11');
  const [range, setRange] = useState<{ from: string | null; to: string | null }>({ from: '2026-11-01', to: '2026-11-30' });

  return (
    <SafeAreaView edges={['top']} style={[styles.root, { backgroundColor: colors.bg }]}>
      <NavBar title={t('ui:gallery.title')} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Content gap={24}>
          <SegmentedControl<ThemePreference>
            accessibilityLabel={t('ui:gallery.appearance')}
            segments={[
              { value: 'system', label: t('ui:gallery.system') },
              { value: 'light', label: t('ui:gallery.light') },
              { value: 'dark', label: t('ui:gallery.dark') },
            ]}
            value={pref}
            onChange={setThemePreference}
          />

          <Section title={t('ui:gallery.header')}>
            <View style={[styles.bleed, { backgroundColor: colors.bg }]}>
              <AppHeader shop={{ name: 'Willow & Wick', color: 'shopMoss' }} period="Nov 2026" />
              <AppHeader shop="all" period="Nov 2026" />
              <AppHeader shop={{ name: 'Second Bloom Vintage', color: 'shopClay' }} />
              <NavBar title="Listing detail" onBack={() => {}} action="Edit" onAction={() => {}} />
            </View>
          </Section>

          <Section title={t('ui:gallery.money')}>
            <Card>
              <Txt style={[font(500, 14, 20), { color: colors.inkMuted }]}>Net profit · Nov 2026</Txt>
              <Money cents={9343} size="hero" tone="profit" label="Net profit" />
              <Delta cents={4120} suffix="vs Oct" />
              <View style={styles.wrapRow}>
                <Money cents={-5021} size="hero" tone="profit" />
              </View>
              <View style={styles.wrapRow}>
                <Money cents={58255} />
                <Money cents={-717} />
                <Money cents={1443} tone="profit" />
                <Money cents={740} estimated />
                <Delta cents={-1200} suffix="vs Oct" />
              </View>
            </Card>
          </Section>

          <Section title={t('ui:gallery.chips')}>
            <View style={styles.wrapRow}>
              {LISTING_STATUS.map((k) => (
                <StatusChip key={k} kind={k} />
              ))}
            </View>
            <View style={styles.wrapRow}>
              {ORDER_STATUS.map((k) => (
                <StatusChip key={k} kind={k} cents={1000} />
              ))}
            </View>
          </Section>

          <Section title={t('ui:gallery.statTile')}>
            <StatGrid>
              <StatTile label="Revenue" value="$582.55" sub="22 sold" />
              <StatTile label="Etsy fees" value="$82.34" sub="14.1% of revenue" />
              <StatTile label="Ad spend" value="$142.00" sub="3 entries" />
              <StatTile label="ROAS" value="2.01×" sub="Break-even 2.47×" />
            </StatGrid>
          </Section>

          <Section title={t('ui:gallery.waterfall')}>
            <Card>
              <Waterfall
                revenueCents={58255}
                steps={[
                  { label: 'Etsy fees', cents: 8234, explain: 'Etsy fees: transaction 6.5%, processing 3% + $0.25, renewals, Offsite Ads.' },
                  { label: 'Labels', cents: 9960 },
                  { label: 'Unit costs', cents: 15770 },
                  { label: 'Refunds', cents: 748 },
                  { label: 'Etsy Ads', cents: 14200 },
                ]}
                netCents={9343}
              />
            </Card>
            <Card>
              <Waterfall
                revenueCents={23460}
                steps={[
                  { label: 'Etsy fees', cents: 3612 },
                  { label: 'Labels', cents: 5180 },
                  { label: 'Unit costs', cents: 8050 },
                  { label: 'Etsy Ads', cents: 11639 },
                ]}
                netCents={-5021}
              />
            </Card>
          </Section>

          <Section title={t('ui:gallery.roasBar')}>
            <Card>
              <Txt variant="caption" color="inkMuted">
                Cedar &amp; Smoke — below break-even
              </Txt>
              <RoasBar roas={1.9} breakEven={3.54} />
            </Card>
            <Card>
              <Txt variant="caption" color="inkMuted">
                Lavender Soy — above
              </Txt>
              <RoasBar roas={2.62} breakEven={1.94} />
            </Card>
            <Card>
              <Txt variant="caption" color="inkMuted">
                1970s Pyrex — no ads · Loses before ads
              </Txt>
              <RoasBar roas={null} breakEven={12.48} />
              <RoasBar roas={null} breakEven={null} />
            </Card>
          </Section>

          <Section title={t('ui:gallery.listingCard')}>
            <ListingCard
              name="Cedar & Smoke Candle 12 oz"
              shopName="Willow & Wick"
              shopColor="shopMoss"
              sold={7}
              revenueCents={23460}
              netCents={-5021}
              marginPct={-21.4}
              roas={1.9}
              breakEven={3.54}
              status="losingMoney"
              onPress={() => {}}
            />
            <ListingCard
              name="Custom Name Candle"
              shopName="Willow & Wick"
              shopColor="shopMoss"
              sold={3}
              revenueCents={14300}
              netCents={5941}
              marginPct={41.5}
              roas={2.27}
              breakEven={2.26}
              status="profitable"
              onPress={() => {}}
            />
            <ListingCard
              name="1970s Pyrex Mixing Bowl"
              shopName="Second Bloom Vintage"
              shopColor="shopClay"
              showShop
              sold={2}
              revenueCents={9600}
              netCents={769}
              marginPct={8}
              roas={null}
              breakEven={12.48}
              status="noAds"
              onPress={() => {}}
            />
            <ListingCard
              name="Lavender Soy Candle 8 oz"
              shopName="Willow & Wick"
              shopColor="shopMoss"
              sold={0}
              revenueCents={0}
              netCents={0}
              marginPct={null}
              roas={null}
              breakEven={null}
              status="noSales"
            />
          </Section>

          <Section title={t('ui:gallery.buttons')}>
            <Button label="Save order" onPress={() => {}} />
            <Button label="Add order" variant="secondary" onPress={() => {}} />
            <Button label="Explore with sample shops" variant="text" onPress={() => {}} />
            <Button label="Delete" variant="destructive" onPress={() => {}} />
            <Txt variant="caption" color="inkMuted">
              {t('ui:gallery.states')}
            </Txt>
            {STATES.map((s) => (
              <Button key={s} label="Save" state={s} onPress={() => {}} />
            ))}
            <View style={styles.wrapRow}>
              <Button label="Add ad spend" size="sm" onPress={() => {}} />
              <Button label="Try again" size="sm" variant="secondary" onPress={() => {}} />
            </View>
          </Section>

          <Section title={t('ui:gallery.fields')}>
            <MoneyField label="Unit cost" cents={unitCost} onChangeCents={setUnitCost} help="Materials and packaging for one unit." />
            <MoneyField label="Sales tax collected by Etsy" cents={203} onChangeCents={() => {}} state="focus" help="Focused" />
            <MoneyField
              label="Amount refunded"
              cents={refund}
              onChangeCents={setRefund}
              error={refund != null && refund > 5200 ? "Can't refund more than $52.00." : null}
            />
            <MoneyField label="Unit cost" cents={0} onChangeCents={() => {}} warning="Unit cost is $0 — profit may look higher than it is." />
            <PercentField label="Transaction fee" basisPoints={fee} onChangeBasisPoints={setFee} />
            <TextField label="Etsy shop URL or name" optional placeholder="etsy.com/shop/…" />
            <View style={styles.field}>
              <Txt variant="label">Offsite Ads fee</Txt>
              <SegmentedControl
                segments={[
                  { value: '15', label: '15%' },
                  { value: '12', label: '12%' },
                  { value: 'out', label: 'Opted out' },
                ]}
                value={offsite}
                onChange={setOffsite}
              />
            </View>
            <ListGroup>
              <ListRow title="Count my time" value={<Switch value={sw} onValueChange={setSw} accessibilityLabel="Count my time" />} />
            </ListGroup>
          </Section>

          <Section title={t('ui:gallery.dates')}>
            <DateField label="Date" value={date} onChange={setDate} max="2026-12-31" />
            <DateField label="Applies from" value={since} onChange={setSince} allowBeginning help="Fee schedule version start." />
            <MonthField label="Month" value={month} onChange={setMonth} max="2026-12" />
            <DateRangeField label="Custom period" from={range.from} to={range.to} onChange={setRange} />
            <DateRangeField label="Custom period (error)" from="2026-11-30" to="2026-11-01" onChange={() => {}} />
            <DateField label="Date" value={null} onChange={() => {}} error="Choose the order date." />
          </Section>

          <Section title={t('ui:gallery.icons')}>
            <View style={styles.wrapRow}>
              {GALLERY_ICONS.map(([name, Icon]) => {
                return (
                  <View key={name} style={styles.iconCell} accessible accessibilityLabel={name}>
                    <Icon color={colors.primary} size={24} strokeWidth={2} />
                    <Txt style={[font(400, 10, 12), { color: colors.inkMuted }]}>{name.replace('Icon', '')}</Txt>
                  </View>
                );
              })}
            </View>
          </Section>

          <Section title={t('ui:gallery.rows')}>
            <ListGroup>
              <ListRow icon={IconOrders} title="How Tallyshop calculates profit" chevron onPress={() => {}} />
              <ListRow
                leading={<View style={[styles.dot, { backgroundColor: colors.shopMoss }]} />}
                title="Willow & Wick"
                subtitle="ROAS 2.01× · break-even 2.47×"
                value={<Money cents={9343} tone="profit" />}
                onPress={() => {}}
              />
              <ListRow title="Second Bloom Vintage" subtitle="No ads · break-even 2.95×" value={<Money cents={10074} tone="profit" />} selected />
              <ListRow title="Total" value="$194.17" total />
            </ListGroup>
            <Card>
              <KeyValue first label="Item price" value="$38.00" />
              <KeyValue label="Etsy fees" value="−$5.26" muted />
              <KeyValue sub label="Transaction 6.5%" value="−$2.47" />
              <KeyValue label="Net profit" value={<Money cents={1443} tone="profit" size="body" />} total />
            </Card>
            <Footer />
          </Section>

          <Section title={t('ui:gallery.tabBar')}>
            <View style={[styles.bleed, styles.tabs]}>
              <TabBarPreview active="index" />
              <TabBarPreview active="ads" />
            </View>
            <Fab icon={IconPlus} accessibilityLabel={t('ui:fab.add')} onPress={() => {}} />
          </Section>

          <Section title={t('ui:gallery.overlays')}>
            <View style={styles.wrapRow}>
              <Button label={t('ui:gallery.showSheet')} size="sm" variant="secondary" onPress={() => setSheet(true)} />
              <Button label={t('ui:gallery.showDialog')} size="sm" variant="secondary" onPress={() => setDialog(true)} />
              <Button
                label={t('ui:gallery.showSnackbar')}
                size="sm"
                variant="secondary"
                onPress={() => showSnackbar({ message: 'Deleted order #3416', actionLabel: t('common:actions.undo'), onAction: () => {} })}
              />
            </View>
            <View style={[styles.stage, { backgroundColor: colors.surface2 }]}>
              <SheetSurface title="Deposit" onCancel={() => {}} primary={{ label: 'Save', onPress: () => {} }}>
                <MoneyField label="Amount" cents={amount} onChangeCents={setAmount} />
                <Button label="Save" onPress={() => {}} />
              </SheetSurface>
            </View>
            <DialogCard
              title={t('common:discardChanges')}
              body="Your order hasn't been saved."
              cancelLabel={t('common:actions.keepEditing')}
              confirmLabel={t('common:actions.discard')}
              onCancel={() => {}}
              onConfirm={() => {}}
            />
            <SnackbarView message="Deleted order #3416" actionLabel={t('common:actions.undo')} />
          </Section>

          <Section title={t('ui:gallery.feedback')}>
            <Card>
              <EmptyState
                icon={IconOrders}
                title="No orders in Nov 2026"
                body="Import your Etsy CSV or add an order to see your profit."
                primary={{ label: 'Import CSV', onPress: () => {} }}
                secondary={{ label: 'Add order', onPress: () => {} }}
              />
            </Card>
            <ReminderCard text="No ad spend entered for Nov 17–30" action="Add ad spend" onAction={() => {}} onDismiss={() => {}} />
            <SuccessCard text="No listing lost money in Nov 2026." />
            <ErrorCard onRetry={() => {}} />
            <SkeletonCard />
            <EmptyState icon={IconImport} title="Import your first CSV" link={{ label: 'How to download it from Etsy', onPress: () => {} }} />
          </Section>

          <Section title={t('ui:gallery.lock')}>
            <View style={[styles.lockBox, { borderColor: colors.border }]}>
              <LockScreen onUnlock={() => {}} />
            </View>
          </Section>

          <Section title={t('ui:gallery.appIcon')}>
            <View style={[styles.wrapRow, styles.center]}>
              <AppMark size={120} radius={28} tile={colors.shopMoss} ink={colors.cream} />
              <AppMark size={72} radius={18} tile={colors.shopMoss} ink={colors.cream} />
              <AppMark size={48} radius={12} tile={colors.shopMoss} ink={colors.cream} />
              <View style={styles.brand}>
                <AppMark size={44} radius={11} tile={colors.shopMoss} ink={colors.cream} />
                <View>
                  <Txt style={font(700, 22, 26)}>Tallyshop</Txt>
                  <Txt variant="caption" color="inkMuted">
                    Listing Profit · for Etsy sellers
                  </Txt>
                </View>
              </View>
            </View>
          </Section>
          <SectionHeader title="§8 sample data" action="See all" onAction={() => {}} />
        </Content>
      </ScrollView>

      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Deposit" dirty={amount !== 12000}>
        <MoneyField label="Amount" cents={amount} onChangeCents={setAmount} />
        <Button label="Save" onPress={() => setSheet(false)} />
      </Sheet>
      <ConfirmDialog
        visible={dialog}
        title={t('common:discardChanges')}
        body="Your order hasn't been saved."
        cancelLabel={t('common:actions.keepEditing')}
        confirmLabel={t('common:actions.discard')}
        onCancel={() => setDialog(false)}
        onConfirm={() => setDialog(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingBottom: 48 },
  section: { gap: 12 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  center: { gap: 20 },
  bleed: { marginHorizontal: -16 },
  tabs: { gap: 12 },
  field: { gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  stage: { borderRadius: 16, paddingTop: 40, overflow: 'hidden' },
  lockBox: { height: 520, borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  iconCell: { width: 64, alignItems: 'center', gap: 4, paddingVertical: 6 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
