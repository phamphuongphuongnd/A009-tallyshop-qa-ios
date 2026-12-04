import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ComponentProps } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { parseId, routes } from '@/routes';
import { router } from '@/services/router';
import { markStartup, STARTUP_TRACE } from '@/services/startupTrace';
import { font, useTheme } from '@/theme';
import {
  Card,
  Content,
  EmptyState,
  EstTag,
  Footer,
  IconBack,
  IconButton,
  IconListings,
  KeyValue,
  ListGroup,
  ListRow,
  ListingThumb,
  Money,
  RoasBar,
  SectionHeader,
  SegmentedControl,
  StatusChip,
  TextButton,
  Txt,
  Waterfall,
  formatMoney,
  formatPercent,
  glueSign,
} from '@/ui';

import { formatDayMonth } from '../../period/format';
import { DataBoundary, GuideLink, PeriodPill, ScreenFrame } from '../../profit/components/bits';
import { useAfterTransition } from '../../shell/afterTransition';
import type { ListingDetail } from '../../profit/listingDetail';
import { labelWaterfall } from '../../overview/overview';
import { listingMetaOf, useListingDetail } from '../../profit/useProfit';
import { useListingCosts } from '../logic/hooks';
import { parseS07Hide, type S07Hidden } from '../s07Hide';

/** S-07 Listing detail — product.md §5 S-07, mockup 05-listing-detail. Numbers 2C, Costs section 2A (`useListingCosts`). */
export default function ListingDetailScreen() {
  const { id, hide } = useLocalSearchParams<{ id: string; hide?: string }>();
  const listingId = parseId(id);
  return (
    <ScreenFrame id="S-07" bottom>
      <DataBoundary>{listingId === null ? <Missing /> : <Detail listingId={listingId} hide={hide} />}</DataBoundary>
    </ScreenFrame>
  );
}

function TopBar({ periodLabel, onEdit }: { periodLabel?: string; onEdit?: () => void }) {
  return (
    <View style={styles.bar}>
      <IconButton icon={IconBack} accessibilityLabel={t('common:actions.back')} onPress={() => router.back()} />
      <View style={styles.flex} />
      {periodLabel ? <PeriodPill label={periodLabel} /> : null}
      {onEdit ? <TextButton label={t('common:actions.edit')} onPress={onEdit} /> : null}
    </View>
  );
}

function Missing() {
  return (
    <View style={styles.flex}>
      <TopBar />
      <Content>
        <EmptyState icon={IconListings} title={t('profit:s07.notFound')} />
      </Content>
    </View>
  );
}

/**
 * B-21: a listing can have dozens of ad entries in a year (33 on the 5k data set ≈ 400 of S-07's 650 views, ~1 s of the
 * A13's UI thread). The first ADS_PREVIEW lines show, the rest open in place ("Show all N ad entries").
 */
const ADS_PREVIEW = 5;

let s07Opens = 0;

/**
 * B-21 trace (1A's startup trace sink, release builds keep it): one logcat line per S-07 milestone, per open —
 * `s07.N.render` (the screen's JS starts), `.ready` (data + first frame committed), `.more` (lower part committed after
 * the push), `.frame` (next frame after that). Read: adb logcat -v epoch -s ReactNativeJS | grep "startup s07"
 */
function useS07Trace(ready: boolean, more: boolean, off: S07Hidden): void {
  const [open] = useState(() => {
    const n = ++s07Opens;
    markStartup(`s07.${n}.render${off.active ? `.hide-${off.label}` : ''}`);
    return n;
  });
  useEffect(() => {
    if (ready) markStartup(`s07.${open}.ready`);
  }, [ready, open]);
  useEffect(() => {
    if (!more) return;
    markStartup(`s07.${open}.more`);
    const id = requestAnimationFrame(() => markStartup(`s07.${open}.frame`));
    return () => cancelAnimationFrame(id);
  }, [more, open]);
}

function Detail({ listingId, hide }: { listingId: number; hide?: string }) {
  const off = parseS07Hide(hide, STARTUP_TRACE);
  const { detail, listing, sp } = useListingDetail(listingId);
  const costs = useListingCosts(listingId);
  // From this listing's own row + its shop (not the photo / colour of every listing in the app).
  const meta = listing ? listingMetaOf(listing.photoPath, sp.shops.find((x) => x.id === listing.shopId)?.color) : undefined;
  const more = useAfterTransition();
  const [showAllAds, setShowAllAds] = useState(false);
  useS07Trace(Boolean(detail && listing), more, off);
  if (!detail || !listing) return <Missing />;
  const d = detail;
  const subtitle = [d.shopName, d.etsyListingId ? t('profit:s07.etsyId', { id: d.etsyListingId }) : null].filter(Boolean).join(' · ');
  const showNumbers = !d.noSales || d.raw.adSpendCents > 0;

  return (
    <View style={styles.flex}>
      <TopBar periodLabel={d.periodLabel} onEdit={() => router.push(routes.listingEdit(listingId))} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Content>
          <View style={styles.head}>
            {off.photo ? <View style={styles.photoOff} /> : <ListingThumb name={d.name} photoUri={meta?.photoUri} shopColor={meta?.shopColor ?? 'shopMoss'} size={72} />}
            <View style={styles.grow}>
              <Txt variant="title" accessibilityRole="header">
                {d.name}
              </Txt>
              {subtitle ? (
                <Txt variant="caption" color="inkMuted">
                  {subtitle}
                </Txt>
              ) : null}
            </View>
          </View>

          {showNumbers ? (
            <>
              {off.hero ? null : <Hero d={d} noRoas={off.roas} />}
              {more && !off.lower ? (
                <>
                  {off.moneywent ? null : <MoneyWent d={d} />}
                  {off.waterfall ? null : (
                  <Card>
                    <View style={styles.cardHead}>
                      <Txt style={font(600, 15, 20)}>{t('profit:s07.waterfallTitle')}</Txt>
                      <Txt variant="caption" color="inkMuted">
                        {d.periodLabel}
                      </Txt>
                    </View>
                    <WaterfallOf d={d} />
                  </Card>
                  )}
                </>
              ) : null}
            </>
          ) : (
            <Card>
              <Txt style={font(600, 15, 20)}>{d.noSalesText}</Txt>
            </Card>
          )}

          {/* B-21: head + hero during the push; money went / waterfall / orders / ads / costs once the slide has ended. */}
          {more && !off.lower ? (
            <>
            {d.orders.length > 0 && !off.orders ? (
              <>
                <SectionHeader
                  title={t('profit:s07.orders')}
                  action={d.ordersTotal > d.orders.length ? t('profit:s07.seeAllCount', { count: d.ordersTotal }) : undefined}
                  onAction={() => router.push(routes.orders({ listingId }))}
                />
                <ListGroup>
                  {d.orders.map((o) => {
                    const tags = [t('profit:s07.qty', { count: o.qty }), o.offsite ? t('profit:s07.offsite') : null, o.refunded ? t('profit:s07.refunded') : null];
                    return (
                      <Row
                        lite={off.rows}
                        key={String(o.orderId)}
                        title={
                          o.etsyOrderId
                            ? t('profit:s07.orderTitle', { num: o.etsyOrderId, date: formatDayMonth(o.orderDate) })
                            : t('profit:s07.orderTitleManual', { date: formatDayMonth(o.orderDate) })
                        }
                        subtitle={tags.filter(Boolean).join(' · ')}
                        value={
                          <View style={styles.right}>
                            <Money cents={o.profitBeforeAdsCents} size="row" tone="profit" />
                            <Txt variant="caption" color="inkMuted">
                              {t('profit:s07.beforeAds')}
                            </Txt>
                          </View>
                        }
                        onPress={() => router.push(routes.order(o.orderId))}
                      />
                    );
                  })}
                </ListGroup>
              </>
            ) : null}

            {off.ads ? null : (
            <View style={styles.secRow}>
              <Txt variant="headline" accessibilityRole="header" style={styles.flex}>
                {t('profit:s07.etsyAds')}
              </Txt>
              <TextButton label={`+ ${t('profit:s07.addAdSpend')}`} onPress={() => router.push(routes.adSpendNew({ shopId: d.shopId, listingId }))} />
            </View>
            )}
            {d.ads.length > 0 && !off.ads ? (
              <>
              <ListGroup>
                {(showAllAds ? d.ads : d.ads.slice(0, ADS_PREVIEW)).map((a) => (
                  <Row
                    lite={off.rows}
                    key={`${a.kind}:${String(a.entryId)}`}
                    title={a.title}
                    subtitle={a.subtitle}
                    value={
                      a.kind === 'split' ? (
                        <View style={styles.inline}>
                          <Money cents={a.spendCents} size="row" tone="plain" />
                          <EstTag />
                        </View>
                      ) : undefined
                    }
                    onPress={() => router.push(routes.adSpendEdit(a.entryId))}
                  />
                ))}
              </ListGroup>
              {d.ads.length > ADS_PREVIEW ? (
                <TextButton
                  label={showAllAds ? t('profit:s07.adsShowLess') : t('profit:s07.adsShowAll', { count: d.ads.length })}
                  onPress={() => setShowAllAds((v) => !v)}
                />
              ) : null}
              </>
            ) : null}

            {costs && !off.costs ? (
              <>
                <SectionHeader title={t('profit:s07.costs')} />
                <ListGroup>
                  <Row
                    lite={off.rows}
                    title={t('profit:s07.unitCost')}
                    value={
                      costs.unitCost.cents === null
                        ? t('profit:s07.noCost')
                        : costs.unitCost.fromText
                          ? t('profit:s07.costSince', { amount: formatMoney(costs.unitCost.cents), date: costs.unitCost.fromText })
                          : formatMoney(costs.unitCost.cents)
                    }
                    chevron
                    onPress={() => router.push(routes.unitCosts(listingId))}
                  />
                  {costs.variations.map((v) => (
                    <Row
                      lite={off.rows}
                      key={v.variation.id}
                      title={v.variation.name}
                      value={
                        v.effectiveCents === null
                          ? t('profit:s07.noCost')
                          : v.ownCents === null
                            ? t('profit:s07.variationInherited', { amount: formatMoney(v.effectiveCents) })
                            : formatMoney(v.effectiveCents)
                      }
                      chevron
                      onPress={() => router.push(routes.unitCosts(listingId, { variationId: v.variation.id }))}
                    />
                  ))}
                  <Row
                    lite={off.rows}
                    title={t('profit:s07.defaultLabel', { amount: formatMoney(costs.defaultLabelCents) })}
                    value={<EstTag />}
                  />
                  {costs.laborMinutes !== null ? <Row lite={off.rows} title={t('profit:s07.labor', { minutes: costs.laborMinutes })} /> : null}
                </ListGroup>
              </>
            ) : null}
            </>
          ) : null}
          <Footer />
        </Content>
      </ScrollView>
    </View>
  );
}

/** Bisect (s07Hide.ts): `lite` swaps the ListRow for one plain Txt line; otherwise exactly ListRow. */
function Row({ lite, ...p }: ComponentProps<typeof ListRow> & { lite: boolean }) {
  return lite ? <Txt variant="caption">{String(p.title)}</Txt> : <ListRow {...p} />;
}

function Hero({ d, noRoas }: { d: ListingDetail; noRoas?: boolean }) {
  const { colors } = useTheme();
  const parts = [
    d.hero.marginPct === null ? null : { label: t('profit:s07.marginLabel'), value: glueSign(formatPercent(d.hero.marginPct)), neg: d.hero.marginPct < 0 },
    d.hero.afterLaborCents === null ? null : { label: t('profit:s07.afterLabor'), value: glueSign(formatMoney(d.hero.afterLaborCents)), neg: d.hero.afterLaborCents < 0 },
  ].filter((x): x is { label: string; value: string; neg: boolean } => x !== null);
  return (
    <Card>
      <View style={styles.cardHead}>
        <Txt variant="caption" color="inkMuted" style={styles.flex}>
          {t('profit:s07.netProfit', { period: d.periodLabel })}
        </Txt>
        <StatusChip kind={d.roas.status} />
      </View>
      <Money cents={d.hero.netCents} size="hero" tone="profit" label={t('profit:s04.netProfit')} />
      {parts.length > 0 ? (
        <Txt style={[font(400, 13, 18), { color: colors.inkMuted }]}>
          {parts.map((p, i) => (
            <Txt key={p.label} style={[font(400, 13, 18), { color: colors.inkMuted }]}>
              {i > 0 ? ' · ' : ''}
              {`${p.label} `}
              <Txt style={[font(600, 13, 18), { color: p.neg ? colors.loss : colors.ink, fontVariant: ['tabular-nums'] }]}>{p.value}</Txt>
            </Txt>
          ))}
        </Txt>
      ) : null}
      {noRoas ? null : (
      <View style={styles.roas}>
        <RoasBar roas={d.roas.roasHundredths === null ? null : d.roas.roasHundredths / 100} breakEven={d.roas.breakEvenHundredths === null ? null : d.roas.breakEvenHundredths / 100} />
      </View>
      )}
      {d.roas.roas !== null ? (
        <Txt variant="caption" color="inkMuted">
          {t('profit:s07.belowExplain')}
        </Txt>
      ) : null}
      <GuideLink slug="roas-break-even" />
    </Card>
  );
}

function MoneyWent({ d }: { d: ListingDetail }) {
  const [mode, setMode] = useState<'total' | 'perSale'>('total');
  const ps = d.perSale;
  const r = d.raw;
  const estLabel = r.estimatedLabelOrders > 0;
  const rows: { label: string; cents: number; est?: boolean }[] =
    mode === 'perSale' && ps
      ? [
          { label: t('profit:s07.perSaleLine.avgPrice'), cents: ps.avgPrice },
          { label: t('profit:s07.perSaleLine.etsyFees'), cents: -ps.etsyFees },
          { label: t('profit:s07.perSaleLine.label'), cents: -ps.label, est: estLabel },
          { label: t('profit:s07.perSaleLine.unitCost'), cents: -ps.unitCost },
          ...(ps.refunds ? [{ label: t('profit:s07.perSaleLine.refunds'), cents: -ps.refunds }] : []),
          { label: t('profit:s07.perSaleLine.ads'), cents: -ps.ads },
        ]
      : [
          { label: t('profit:waterfall.revenue'), cents: r.revenue },
          { label: t('profit:waterfall.etsyFees'), cents: -r.etsyFees },
          { label: t('profit:waterfall.labels'), cents: -r.label, est: estLabel },
          { label: t('profit:waterfall.unitCosts'), cents: -r.unitCost },
          ...(r.refunds ? [{ label: t('profit:waterfall.refunds'), cents: -r.refunds }] : []),
          { label: t('profit:waterfall.etsyAds'), cents: -r.adSpendCents },
        ];
  const total = mode === 'perSale' && ps ? { label: t('profit:s07.netPerSale'), cents: ps.net } : { label: t('profit:waterfall.netProfit'), cents: r.netProfit };
  return (
    <Card>
      <Txt style={font(600, 15, 20)}>{t('profit:s07.whereMoney')}</Txt>
      {ps ? (
        <View style={styles.seg}>
          <SegmentedControl
            segments={[
              { value: 'total', label: t('profit:s07.total') },
              { value: 'perSale', label: t('profit:s07.perSale') },
            ]}
            value={mode}
            onChange={setMode}
          />
        </View>
      ) : null}
      {rows.map((row, i) => (
        <KeyValue
          key={row.label}
          first={i === 0}
          label={row.label}
          value={
            <View style={styles.inline}>
              {row.est ? <EstTag /> : null}
              <Money cents={row.cents} size="body" tone="plain" arrow={false} />
            </View>
          }
        />
      ))}
      <KeyValue total label={total.label} value={<Money cents={total.cents} size="row" tone="profit" />} />
    </Card>
  );
}

function WaterfallOf({ d }: { d: ListingDetail }) {
  const steps = labelWaterfall(d.waterfall);
  const rev = steps[0];
  const net = steps[steps.length - 1];
  return (
    <Waterfall
      revenueCents={rev.amountCents}
      revenueLabel={rev.label}
      revenueExplain={rev.explain}
      steps={steps.slice(1, -1).filter((s) => s.amountCents !== 0 || s.key !== 'refunds').map((s) => ({ label: s.label, cents: -s.amountCents, explain: s.explain }))}
      netCents={net.amountCents}
      netLabel={net.label}
      netExplain={net.explain}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  photoOff: { width: 72, height: 72 },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4, paddingRight: 8, minHeight: 52 },
  scroll: { paddingBottom: 24 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' },
  roas: { marginTop: 10, marginBottom: 6 },
  seg: { marginVertical: 10 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  right: { alignItems: 'flex-end' },
  secRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, minHeight: 48 },
});
