import { CalendarDays } from 'lucide-react-native';
import { FlashList } from '@shopify/flash-list';
import { StyleSheet, View } from 'react-native';

import { formatRoas } from '@/engine';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { font, useTheme } from '@/theme';
import {
  Card,
  Content,
  EmptyState,
  useLayoutInfo,
  Footer,
  IconAds,
  ListRow,
  Money,
  ReminderCard,
  RoasBar,
  SectionHeader,
  StatusChip,
  Txt,
  showSnackbar,
} from '@/ui';

import { DataBoundary, GuideLink, ScreenFrame } from '../../profit/components/bits';
import { SwipeRow } from '../../profit/components/SwipeRow';
import { useAfterFrame, usePeriodViewReady } from '@/state';

import { AddMenu, FAB_SPACE, FabClear, TabLoading, TabScreenHeader, useSnackbarAboveFab } from '../../shell';
import { money } from '../../profit/format';
import type { AdEntryGroup, AdsListingRow, AdsView } from '../adsView';
import { useAdsView } from '../useAds';

/** S-15 Ads (tab 4) — product.md §5 S-15, mockup 10-ads. */
export default function AdsScreen() {
  return (
    <ScreenFrame id="S-15">
      <DataBoundary>
        <Ads />
      </DataBoundary>
    </ScreenFrame>
  );
}

const roas = (h: number | null, none = '—') => formatRoas(h, none);

type Item =
  | { type: 'top' }
  | { type: 'rowsHeader' }
  | { type: 'row'; row: AdsListingRow; first: boolean; last: boolean }
  | { type: 'groupsHeader' }
  | { type: 'group'; group: AdEntryGroup }
  | { type: 'bottom' };

/** Flat list items: the listing rows and entry groups can be hundreds (B-11: ~1,000 entries in a year) → FlashList. */
export function adsItems(vm: AdsView): Item[] {
  const items: Item[] = [{ type: 'top' }];
  if (vm.rows.length > 0) {
    items.push({ type: 'rowsHeader' });
    vm.rows.forEach((row, i) => items.push({ type: 'row', row, first: i === 0, last: i === vm.rows.length - 1 }));
  }
  if (vm.groups.length > 0) {
    items.push({ type: 'groupsHeader' });
    for (const group of vm.groups) items.push({ type: 'group', group });
  }
  items.push({ type: 'bottom' });
  return items;
}

const itemKey = (it: Item) => (it.type === 'row' ? `row:${it.row.key}` : it.type === 'group' ? `group:${it.group.key}` : it.type);

function rowSubtitle(r: AdsListingRow): string {
  const spent = t('profit:s15.spentLine', { spend: money(r.spendCents), revenue: money(r.adRevenueCents) });
  return `${spent}\n${t('ui:roas.roas')} ${roas(r.roasHundredths)} · ${t('ui:roas.breakEven')} ${roas(r.breakEvenHundredths, t('ui:roas.na'))}`;
}

/** Perf round 2: header + skeleton on the first frame of a new (shops, period); the numbers one frame later. */
function Ads() {
  const { ready, sp } = usePeriodViewReady();
  return ready ? <AdsBody /> : <TabLoading sp={sp} cards={2} />;
}

function AdsBody() {
  const { vm, sp, closeHelp, deleteGroup, undoDelete } = useAdsView();
  const { colors, radius } = useTheme();
  useSnackbarAboveFab();
  const allItems = useAfterFrame('s15-items');
  const { stacked } = useLayoutInfo();
  const newFor = (shopId?: number, from?: string, to?: string) => router.push(routes.adSpendNew({ shopId: shopId ?? sp.shop?.id, from, to }));

  const render = (it: Item) => {
    switch (it.type) {
      case 'top':
        return (
          <Content>
            {vm.empty ? null : (
              <Card>
                <View style={styles.head}>
                  <Txt variant="caption" color="inkMuted" style={styles.flex}>
                    {t('profit:s15.heroTitle', { period: vm.periodLabel })}
                  </Txt>
                  <StatusChip kind={vm.hero.status} />
                </View>
                <Money cents={vm.hero.adSpendCents} size="hero" tone="plain" label={t('profit:s15.adSpend')} />
                <View style={styles.bar}>
                  <RoasBar
                    roas={vm.hero.roasHundredths === null ? null : vm.hero.roasHundredths / 100}
                    breakEven={vm.hero.breakEvenHundredths === null ? null : vm.hero.breakEvenHundredths / 100}
                  />
                </View>
                <GuideLink slug="roas-break-even" />
              </Card>
            )}
            {vm.gapText && vm.gap ? (
              <ReminderCard compact={stacked} icon={CalendarDays} text={vm.gapText} action={t('profit:reminders.addAdSpend')} onAction={() => newFor(Number(vm.gap?.shopId), vm.gap?.from, vm.gap?.to)} />
            ) : null}
            {vm.showHelp ? <ReminderCard compact={stacked} icon={IconAds} text={vm.helpText} onDismiss={closeHelp} /> : null}
            {vm.empty ? (
              <FabClear>
                <EmptyState
                  icon={IconAds}
                  title={vm.emptyTitle ?? ''}
                  body={t('profit:s15.empty.body')}
                  primary={{ label: t('profit:s15.empty.action'), onPress: () => newFor() }}
                  link={{ label: t('guide:articles.ads-spend.title'), onPress: () => router.push(routes.guideArticle('ads-spend')) }}
                />
              </FabClear>
            ) : null}
          </Content>
        );
      case 'rowsHeader':
        return (
          <Content>
            <View style={styles.secRow}>
              <Txt variant="headline" accessibilityRole="header" style={styles.flex}>
                {t('profit:s15.listingsWithAds')}
              </Txt>
              <Txt variant="caption" color="inkMuted">
                {t('profit:s15.worstFirst')}
              </Txt>
            </View>
          </Content>
        );
      case 'row': {
        const r = it.row;
        return (
          <Content>
            <View
              style={[
                styles.rowBox,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderTopWidth: it.first ? 1 : StyleSheet.hairlineWidth,
                  borderBottomWidth: it.last ? 1 : 0,
                  borderTopLeftRadius: it.first ? radius.card : 0,
                  borderTopRightRadius: it.first ? radius.card : 0,
                  borderBottomLeftRadius: it.last ? radius.card : 0,
                  borderBottomRightRadius: it.last ? radius.card : 0,
                },
              ]}
            >
              <ListRow
                title={r.shopName ? `${r.name} · ${r.shopName}` : r.name}
                subtitle={rowSubtitle(r)}
                value={<Money cents={r.netCents} size="row" tone="profit" />}
                onPress={() => router.push(routes.listing(r.listingId))}
              />
            </View>
          </Content>
        );
      }
      case 'groupsHeader':
        return (
          <Content>
            <SectionHeader title={t('profit:s15.entries')} />
          </Content>
        );
      case 'group': {
        const g = it.group;
        return (
          <Content style={styles.groupItem}>
            <SwipeRow
              actionLabel={t('profit:s15.delete')}
              destructive
              radius={radius.card}
              onAction={() => {
                const rows = deleteGroup(g.entryIds.map(Number));
                showSnackbar({ message: t('profit:s15.deleted'), actionLabel: t('common:actions.undo'), onAction: () => undoDelete(rows) });
              }}
            >
              <View style={[styles.group, { borderColor: colors.border, borderRadius: radius.card }]}>
                <ListRow
                  title={g.shopName ? `${g.title} · ${g.shopName}` : g.title}
                  subtitle={g.subtitle}
                  value={<Txt style={[font(600, 15, 20), { fontVariant: ['tabular-nums'] }]}>{money(g.spendCents)}</Txt>}
                  chevron
                  onPress={() => router.push(routes.adSpendEdit(g.entryIds[0]))}
                  accessibilityLabel={g.text}
                />
              </View>
            </SwipeRow>
          </Content>
        );
      }
      case 'bottom':
        return (
          <Content>
            {!vm.empty ? <GuideLink slug="ads-spend" /> : null}
            <Footer />
          </Content>
        );
    }
  };

  return (
    <View style={styles.flex}>
      <TabScreenHeader sp={sp} />
      <FlashList
        // First frame: hero + the first rows; the rest (up to ~1,000 entries) one frame later.
        data={allItems ? adsItems(vm) : adsItems(vm).slice(0, 6)}
        keyExtractor={itemKey}
        // B-21: lay out less off screen on the first open (default 250 dp); rows are short.
        drawDistance={120}
        getItemType={(it) => it.type}
        renderItem={({ item }) => render(item)}
        contentContainerStyle={{ paddingBottom: FAB_SPACE }}
      />
      <AddMenu sp={sp} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  bar: { marginTop: 10 },
  secRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, minHeight: 48, flexWrap: 'wrap' },
  groupItem: { paddingBottom: 8 },
  rowBox: { borderLeftWidth: 1, borderRightWidth: 1, overflow: 'hidden' },
  group: { borderWidth: 1, overflow: 'hidden' },
});
