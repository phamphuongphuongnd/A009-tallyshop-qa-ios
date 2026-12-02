import { CalendarDays } from 'lucide-react-native';
import { ScrollView, StyleSheet, View } from 'react-native';

import { formatRoas } from '@/engine';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { font, useTheme } from '@/theme';
import {
  Card,
  Content,
  EmptyState,
  Footer,
  IconAds,
  ListGroup,
  ListRow,
  Money,
  ReminderCard,
  RoasBar,
  SectionHeader,
  StatusChip,
  Txt,
  showSnackbar,
  useSnackbarOffset,
} from '@/ui';

import { DataBoundary, GuideLink, ScreenFrame } from '../../profit/components/bits';
import { SwipeRow } from '../../profit/components/SwipeRow';
import { AddMenu, FAB_SPACE, TabScreenHeader } from '../../shell';
import { money } from '../../profit/format';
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

function Ads() {
  const { vm, sp, closeHelp, deleteGroup, undoDelete } = useAdsView();
  const { colors, radius } = useTheme();
  useSnackbarOffset(FAB_SPACE - 16);
  const newFor = (shopId?: number, from?: string, to?: string) => router.push(routes.adSpendNew({ shopId: shopId ?? sp.shop?.id, from, to }));

  return (
    <View style={styles.flex}>
      <TabScreenHeader sp={sp} />
      <ScrollView contentContainerStyle={{ paddingBottom: FAB_SPACE }}>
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
            <ReminderCard icon={CalendarDays} text={vm.gapText} action={t('profit:reminders.addAdSpend')} onAction={() => newFor(Number(vm.gap?.shopId), vm.gap?.from, vm.gap?.to)} />
          ) : null}
          {vm.showHelp ? <ReminderCard icon={IconAds} text={vm.helpText} onDismiss={closeHelp} /> : null}

          {vm.empty ? (
            <EmptyState
              icon={IconAds}
              title={vm.emptyTitle ?? ''}
              body={t('profit:s15.empty.body')}
              primary={{ label: t('profit:s15.empty.action'), onPress: () => newFor() }}
              link={{ label: t('guide:articles.ads-spend.title'), onPress: () => router.push(routes.guideArticle('ads-spend')) }}
            />
          ) : null}

          {vm.rows.length > 0 ? (
            <>
              <View style={styles.secRow}>
                <Txt variant="headline" accessibilityRole="header" style={styles.flex}>
                  {t('profit:s15.listingsWithAds')}
                </Txt>
                <Txt variant="caption" color="inkMuted">
                  {t('profit:s15.worstFirst')}
                </Txt>
              </View>
              <ListGroup>
                {vm.rows.map((r) => (
                  <ListRow
                    key={r.key}
                    title={r.shopName ? `${r.name} · ${r.shopName}` : r.name}
                    subtitle={`${t('profit:s15.spentLine', { spend: money(r.spendCents), revenue: money(r.adRevenueCents) })}\n${t('ui:roas.roas')} ${roas(r.roasHundredths)} · ${t('ui:roas.breakEven')} ${roas(r.breakEvenHundredths, t('ui:roas.na'))}`}
                    value={<Money cents={r.netCents} size="row" tone="profit" />}
                    onPress={() => router.push(routes.listing(r.listingId))}
                  />
                ))}
              </ListGroup>
            </>
          ) : null}

          {vm.groups.length > 0 ? (
            <>
              <SectionHeader title={t('profit:s15.entries')} />
              <View style={styles.groups}>
                {vm.groups.map((g) => (
                  <SwipeRow
                    key={g.key}
                    actionLabel={t('profit:s15.delete')}
                    destructive
                    radius={radius.card}
                    onAction={() => {
                      const rows = deleteGroup(g.entryIds.map(Number));
                      showSnackbar({ message: t('profit:s15.deleted'), actionLabel: t('common:actions.undo'), onAction: () => undoDelete(rows) });
                    }}
                  >
                    <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.card }]}>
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
                ))}
              </View>
            </>
          ) : null}
          {!vm.empty ? <GuideLink slug="ads-spend" /> : null}
          <Footer />
        </Content>
      </ScrollView>
      <AddMenu sp={sp} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  bar: { marginTop: 10 },
  secRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, minHeight: 48, flexWrap: 'wrap' },
  groups: { gap: 8 },
  group: { borderWidth: 1, overflow: 'hidden' },
});
