import { useEffect } from 'react';
import { CalendarDays, DatabaseBackup, Tags } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';

import { formatRoas } from '@/engine';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { font, useTheme } from '@/theme';
import {
  Card,
  Content,
  Delta,
  EmptyState,
  EstTag,
  Footer,
  useLayoutInfo,
  IconChevronRight,
  IconImport,
  IconListings,
  ListGroup,
  ListRow,
  ListingThumb,
  Money,
  ReminderCard,
  SectionHeader,
  StatGrid,
  StatTile,
  StatusChip,
  SuccessCard,
  Txt,
  Waterfall,
  formatPercent,
  type IconComponent,
} from '@/ui';

import { DataBoundary, GuideLink, ScreenFrame } from '../../profit/components/bits';
import { markStartup } from '@/services/startupTrace';
import { releaseIdleQueue, usePeriodViewReady, useWarmPeriodViews } from '@/state';

import { AddMenu, FAB_SPACE, FabClear, TabLoading, TabScreenHeader, themeShopColor, useSnackbarAboveFab } from '../../shell';
import { useListingMeta, useWarmListingTable } from '../../profit/useProfit';
import type { OverviewView, ReminderCard as Reminder, ReminderKind } from '../overview';
import { remindersAfterHero } from '../overview';
import { useOverview } from '../useOverview';

/** Hundredths → "1.90×" (exact, engine); null → "—" or the given text ("n/a"). */
const roas = (h: number | null, none = '—') => formatRoas(h, none);

/** S-04 Overview (tab 1) — product.md §5 S-04, mockup 03-overview. */
export default function OverviewScreen() {
  return (
    <ScreenFrame id="S-04">
      <DataBoundary>
        <Overview />
      </DataBoundary>
    </ScreenFrame>
  );
}

const REMINDER_ICONS: Record<ReminderKind, IconComponent> = {
  adGap: CalendarDays,
  estimatedLabels: Tags,
  backup: DatabaseBackup,
  import: IconImport,
};

function reminderAction(r: Reminder) {
  switch (r.kind) {
    case 'adGap':
      return () => router.push(routes.adSpendNew({ shopId: r.gap?.shopId, from: r.gap?.from, to: r.gap?.to }));
    case 'estimatedLabels':
      return () => router.push(routes.orders({ filter: 'estimated_label' }));
    case 'backup':
      return () => router.push(routes.backup());
    case 'import':
      return () => router.push(routes.importStart());
  }
}

/** Perf round 2: header + skeleton on the first frame of a new (shops, period); the numbers one frame later. */
function Overview() {
  const { ready, sp } = usePeriodViewReady();
  return ready ? <OverviewBody /> : <TabLoading sp={sp} cards={3} />;
}

function OverviewBody() {
  const { vm, sp, model, view, dismiss } = useOverview();
  useWarmListingTable(model, view, sp);
  useWarmPeriodViews(model, sp);
  // B-109 (AX3, iPhone SE): at very large text the header + reminder cards filled the first screen — numbers first.
  const { fontScale, stacked } = useLayoutInfo();
  const heroFirst = remindersAfterHero(fontScale) && !vm.empty;
  const reminders = vm.reminders.map((r) => (
    <ReminderCard
      key={r.id}
      compact={stacked}
      icon={REMINDER_ICONS[r.kind]}
      text={r.text}
      action={r.actionLabel}
      onAction={reminderAction(r)}
      onDismiss={() => dismiss(r.id)}
    />
  ));
  // B-20 startup trace (1A): the numbers are committed on screen — logged once per app start (markStartup ignores repeats).
  useEffect(() => {
    markStartup('numbers');
    // B-35: work done ahead (idle queue) waits for this moment.
    releaseIdleQueue();
  }, []);
  const meta = useListingMeta();
  const { colors } = useTheme();
  useSnackbarAboveFab();

  return (
    <View style={styles.flex}>
      <TabScreenHeader sp={sp} />
      <ScrollView contentContainerStyle={{ paddingBottom: FAB_SPACE }}>
        <Content>
          {heroFirst ? null : reminders}

          {vm.empty ? (
            <FabClear>
              <EmptyState
                icon={IconListings}
                title={vm.emptyTitle ?? ''}
                body={t('profit:s04.empty.body')}
                primary={{ label: t('profit:s04.empty.import'), onPress: () => router.push(routes.importStart({ shopId: sp.shop?.id })) }}
                secondary={{ label: t('profit:s04.empty.addOrder'), onPress: () => router.push(routes.orderNew({ shopId: sp.shop?.id })) }}
                link={{ label: t('profit:s04.empty.howTo'), onPress: () => router.push(routes.guideArticle('etsy-csv')) }}
              />
            </FabClear>
          ) : (
            <>
              <Hero vm={vm} isAll={sp.isAll} />
              <Tiles vm={vm} />
              {heroFirst ? reminders : null}
              {vm.shopRows.length > 0 ? (
                <ListGroup>
                  {vm.shopRows.map((s) => (
                    <ListRow
                      key={String(s.shopId)}
                      leading={<View style={[styles.dot, { backgroundColor: colors[themeShopColor(s.color)] }]} />}
                      title={s.name}
                      subtitle={
                        s.roasHundredths === null
                          ? t('profit:s04.shopRowNoAds', { breakEven: roas(s.breakEvenHundredths, t('ui:roas.na')) })
                          : t('profit:s04.shopRowSub', { roas: roas(s.roasHundredths), breakEven: roas(s.breakEvenHundredths, t('ui:roas.na')) })
                      }
                      value={<Money cents={s.listingsNetCents} size="row" tone="profit" />}
                      onPress={() => sp.setShop(Number(s.shopId))}
                    />
                  ))}
                </ListGroup>
              ) : null}
            </>
          )}

          <Card onPress={() => router.push(routes.payouts())} accessibilityLabel={`${sp.isAll ? t('profit:s04.heldAll') : t('profit:s04.held')}, ${vm.held.text}`}>
            <View style={styles.heldRow}>
              <View style={styles.grow}>
                <View style={styles.inline}>
                  <Txt variant="caption" color="inkMuted">
                    {sp.isAll ? t('profit:s04.heldAll') : t('profit:s04.held')}
                  </Txt>
                  <EstTag />
                </View>
                <Money cents={vm.held.heldCents} size="tile" tone="plain" />
                <Txt variant="caption" color="inkMuted">
                  {vm.held.text}
                </Txt>
              </View>
              <IconChevronRight color={colors.inkMuted} size={20} strokeWidth={2} />
            </View>
          </Card>

          {!vm.empty ? (
            vm.losing.length > 0 ? (
              <>
                <SectionHeader title={t('profit:s04.losing')} action={t('profit:s04.seeAll')} onAction={() => router.push(routes.listings({ filter: 'losing' }))} />
                <ListGroup>
                  {vm.losing.map((l) => {
                    const m = meta.get(Number(l.listingId));
                    const sub = { roas: roas(l.roasHundredths), breakEven: roas(l.breakEvenHundredths, t('ui:roas.na')) };
                    return (
                      <ListRow
                        key={String(l.listingId)}
                        leading={<ListingThumb name={l.name} photoUri={m?.photoUri} shopColor={m?.shopColor ?? 'shopMoss'} size={48} />}
                        title={l.name}
                        subtitle={l.shopName ? t('profit:s04.losingSubShop', { shop: l.shopName, ...sub }) : t('profit:s04.losingSub', sub)}
                        value={<Money cents={l.netCents} size="row" />}
                        onPress={() => router.push(routes.listing(l.listingId))}
                      />
                    );
                  })}
                </ListGroup>
              </>
            ) : vm.noLosersText ? (
              <SuccessCard text={vm.noLosersText} />
            ) : null
          ) : null}
          {!vm.empty ? <GuideLink slug="how-profit" /> : null}
          <Footer />
        </Content>
      </ScrollView>
      <AddMenu sp={sp} />
    </View>
  );
}

function Hero({ vm, isAll }: { vm: OverviewView; isAll: boolean }) {
  const { colors } = useTheme();
  const steps = vm.waterfall.filter((s) => s.key !== 'revenue' && s.key !== 'netProfit');
  const revenue = vm.waterfall[0];
  const net = vm.waterfall[vm.waterfall.length - 1];
  return (
    <Card>
      <Txt variant="caption" color="inkMuted">
        {isAll ? t('profit:s04.netProfitAll') : `${t('profit:s04.netProfit')} · ${vm.periodLabel}`}
      </Txt>
      <Money cents={vm.hero.netCents} size="hero" tone="profit" label={t('profit:s04.netProfit')} />
      {vm.hero.deltaCents !== null && vm.hero.deltaVs ? <Delta cents={vm.hero.deltaCents} suffix={vm.hero.deltaVs} /> : null}
      {vm.hero.afterOverheadsCents !== null || vm.hero.afterLaborCents !== null ? (
        <View style={styles.afterRow}>
          {vm.hero.afterOverheadsCents !== null ? (
            <View style={styles.inline}>
              <Txt style={[font(400, 13, 18), { color: colors.inkMuted }]}>{t('profit:s04.afterOverheads')}</Txt>
              <Money cents={vm.hero.afterOverheadsCents} size="small" tone="profit" />
            </View>
          ) : null}
          {vm.hero.afterLaborCents !== null ? (
            <View style={styles.inline}>
              <Txt style={[font(400, 13, 18), { color: colors.inkMuted }]}>{t('profit:s04.afterLabor')}</Txt>
              <Money cents={vm.hero.afterLaborCents} size="small" tone="profit" />
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.waterfall}>
        <Waterfall
          revenueCents={revenue.amountCents}
          revenueLabel={revenue.label}
          revenueExplain={revenue.explain}
          steps={steps.map((s) => ({ label: s.label, cents: -s.amountCents, explain: s.explain }))}
          netCents={net.amountCents}
          netLabel={net.label}
          netExplain={net.explain}
        />
      </View>
    </Card>
  );
}

function Tiles({ vm }: { vm: OverviewView }) {
  const tl = vm.tiles;
  return (
    <StatGrid>
      <StatTile label={t('profit:s04.tiles.revenue')} value={<Money cents={tl.revenueCents} size="tile" tone="plain" />} sub={t('profit:s04.tiles.sold', { count: tl.units })} />
      <StatTile
        label={t('profit:s04.tiles.etsyFees')}
        value={<Money cents={tl.etsyFeesCents} size="tile" tone="plain" />}
        sub={tl.etsyFeesPct === null ? undefined : t('profit:s04.tiles.feesOfRevenue', { pct: formatPercent(tl.etsyFeesPct) })}
      />
      <StatTile label={t('profit:s04.tiles.adSpend')} value={<Money cents={tl.adSpendCents} size="tile" tone="plain" />} sub={t('profit:s04.tiles.entries', { count: tl.adEntries })} />
      <StatTile
        label={t('profit:s04.tiles.roas')}
        value={
          <View style={styles.roasValue}>
            <Txt style={[font(700, 21, 28), { fontVariant: ['tabular-nums'] }]}>{roas(tl.roasHundredths)}</Txt>
            <StatusChip kind={tl.status} />
          </View>
        }
        sub={t('profit:s04.tiles.breakEven', { value: roas(tl.breakEvenHundredths, t('ui:roas.na')) })}
      />
    </StatGrid>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  afterRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4, marginTop: 6 },
  waterfall: { marginTop: 12 },
  heldRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  roasValue: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
});
