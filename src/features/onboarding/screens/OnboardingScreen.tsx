import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { AppMark, Button, Card, ListingCard, RoasBar, TextButton, Txt, Waterfall, IconClose, IconFile, IconLock, IconShield } from '@/ui';

import {
  ONBOARDING_BODY_MAX_SCALE,
  ONBOARDING_PAGES,
  ONBOARDING_TITLE_MAX_SCALE,
  onboardingLayout,
  onboardingPageText,
  useOnboardingFlow,
  type OnboardingPage,
} from '../index';

/** §8 Cedar & Smoke Candle 12 oz, Nov 2026 — the illustration numbers of the mockup (cents). */
const CEDAR = { revenue: 23460, fees: 3612, labels: 5180, costs: 8050, ads: 11639, net: -5021, roas: 1.9, breakEven: 3.54, sold: 7, margin: -21.4 };

/**
 * S-01 Onboarding (mockup "S-01 · Page 1–3"): three swipeable pages, Skip on 1–2 jumps to 3, dots show progress.
 * Page 3: "Set up my shop" (→ S-02 full screen) · "Explore with sample shops" (§8 → S-04) · "Not affiliated with Etsy, Inc.".
 */
export default function OnboardingScreen() {
  const flow = useOnboardingFlow();
  const { colors } = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const pageWidth = Math.min(width, 640);
  /** Room between the Skip row and the dots: each page scrolls inside it (B-100 / B-104 — it used to grow past it). */
  const [pageHeight, setPageHeight] = useState(0);
  const layout = onboardingLayout(fontScale, pageHeight, { width, height });

  useEffect(() => {
    pager.current?.scrollTo({ x: flow.page * pageWidth, animated: true });
  }, [flow.page, pageWidth]);

  const onSwipe = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    flow.dispatch({ type: 'go', page: Math.round(e.nativeEvent.contentOffset.x / pageWidth) });
  };

  return (
    <SafeAreaView id="S-01" style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={[styles.top, { width: pageWidth }]}>
        {/* On page 3 Skip is only hidden, not removed: its row keeps its height (at large text it is taller than 48). */}
        <View
          style={flow.last ? styles.hidden : undefined}
          pointerEvents={flow.last ? 'none' : 'auto'}
          accessibilityElementsHidden={flow.last}
          importantForAccessibility={flow.last ? 'no-hide-descendants' : 'auto'}
        >
          <TextButton label={t('system:s01.skip')} tone="muted" onPress={() => flow.dispatch({ type: 'skip' })} />
        </View>
      </View>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onSwipe}
        // Back from the first-shop S-02 opens on page 3: be there before the first frame (B-10).
        contentOffset={{ x: flow.page * pageWidth, y: 0 }}
        onContentSizeChange={() => pager.current?.scrollTo({ x: flow.page * pageWidth, animated: false })}
        onLayout={(e) => setPageHeight(Math.round(e.nativeEvent.layout.height))}
        style={[styles.pager, { width: pageWidth }]}
      >
        {([0, 1, 2] as const).map((p) => (
          <ScrollView
            key={p}
            style={{ width: pageWidth, height: pageHeight || undefined }}
            contentContainerStyle={styles.page}
            accessibilityElementsHidden={p !== flow.page}
            importantForAccessibility={p === flow.page ? 'auto' : 'no-hide-descendants'}
          >
            {layout.illustration !== 'none' ? (
              <View style={[styles.stage, layout.illustration === 'compact' && styles.stageCompact, { backgroundColor: colors.primarySoft }]}>
                <Illustration page={p} compact={layout.illustration === 'compact'} />
              </View>
            ) : null}
            <Txt variant="display" accessibilityRole="header" maxFontSizeMultiplier={ONBOARDING_TITLE_MAX_SCALE}>
              {onboardingPageText(p).title}
            </Txt>
            <Txt variant="body" color="inkMuted" maxFontSizeMultiplier={ONBOARDING_BODY_MAX_SCALE}>
              {onboardingPageText(p).subtitle}
            </Txt>
            {p === 2 && layout.actionsInScroll ? (
              <View style={styles.actionsInScroll}>
                <LastPageActions flow={flow} />
              </View>
            ) : null}
          </ScrollView>
        ))}
      </ScrollView>
      <View style={[styles.bottom, { width: pageWidth }]}>
        <Dots page={flow.page} />
        {flow.last ? (
          layout.actionsInScroll ? (
            // Same height as on pages 1–2 (where "Next" is): the pages' room never changes when the page changes, so the
            // height measured for them can't be stale (B-36: last lines of page 3 under the dots).
            <View style={styles.nextSpace} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Button block label={t('system:s01.next')} onPress={() => undefined} />
            </View>
          ) : (
            <LastPageActions flow={flow} />
          )
        ) : (
          <Button block label={t('system:s01.next')} onPress={() => flow.dispatch({ type: 'next' })} />
        )}
      </View>
    </SafeAreaView>
  );
}

/** Page 3: "Set up my shop" · "Explore with sample shops" · "Not affiliated with Etsy, Inc.". */
function LastPageActions({ flow }: { flow: ReturnType<typeof useOnboardingFlow> }) {
  return (
    <>
      <Button block label={t('system:s01.setUp')} onPress={() => router.replace(flow.setUpShop())} disabled={flow.busy} />
      <Button
        variant="text"
        block
        label={flow.busy ? t('system:s01.loading') : t('system:s01.explore')}
        loading={flow.busy}
        onPress={() => {
          const next = flow.exploreSamples();
          if (next) router.replace(next);
        }}
      />
      <Txt variant="caption" color="inkMuted" align="center" maxFontSizeMultiplier={ONBOARDING_BODY_MAX_SCALE}>
        {t('common:notAffiliated')}
      </Txt>
    </>
  );
}

function Dots({ page }: { page: OnboardingPage }) {
  const { colors } = useTheme();
  return (
    <View style={styles.dots} accessible accessibilityLabel={t('system:s01.page', { page: page + 1, total: ONBOARDING_PAGES })}>
      {Array.from({ length: ONBOARDING_PAGES }, (_, i) => (
        <View key={i} style={[styles.dot, i === page ? styles.dotOn : null, { backgroundColor: i === page ? colors.primary : colors.borderStrong }]} />
      ))}
    </View>
  );
}

/** Decorative: the same numbers are in the page text, so screen readers skip it. */
function Illustration({ page, compact }: { page: OnboardingPage; compact: boolean }) {
  const { colors } = useTheme();
  const body = (() => {
    if (page === 0) {
      return (
        <Card>
          <Waterfall
            revenueCents={CEDAR.revenue}
            netCents={CEDAR.net}
            steps={[
              { label: t('system:s01.illus.fees'), cents: CEDAR.fees },
              { label: t('system:s01.illus.labels'), cents: CEDAR.labels },
              { label: t('system:s01.illus.costs'), cents: CEDAR.costs },
              { label: t('system:s01.illus.ads'), cents: CEDAR.ads },
            ]}
          />
        </Card>
      );
    }
    if (page === 1) {
      return (
        <View style={styles.illusCol}>
          <ListingCard
            name={t('system:s01.illus.listing')}
            shopName="Willow & Wick"
            shopColor="shopMoss"
            sold={CEDAR.sold}
            revenueCents={CEDAR.revenue}
            netCents={CEDAR.net}
            marginPct={CEDAR.margin}
            roas={CEDAR.roas}
            breakEven={CEDAR.breakEven}
            status="belowBreakEven"
          />
          <Card>
            <RoasBar roas={CEDAR.roas} breakEven={CEDAR.breakEven} />
          </Card>
        </View>
      );
    }
    return (
      <View style={styles.illusCenter}>
        <AppMark size={compact ? 64 : 112} radius={compact ? 16 : 28} tile={colors.shopMoss} ink={colors.cream} />
        <View style={styles.badges}>
          <Badge icon={IconLock} text={t('system:s01.illus.noLogin')} />
          <Badge icon={IconShield} text={t('system:s01.illus.noAccount')} />
          <Badge icon={IconClose} text={t('system:s01.illus.noAds')} />
        </View>
        {/* Full width: inside the centred column a shrink-wrapped card left the text column (flex 1) at 0 width. */}
        <Card style={styles.fileCard}>
          <View style={styles.fileRow}>
            <IconFile color={colors.inkMuted} size={20} />
            <View style={styles.fileText}>
              <Txt variant="label">EtsySoldOrderItems2026-11.csv</Txt>
              <Txt variant="caption" color="inkMuted">
                {t('system:s01.illus.rows')}
              </Txt>
            </View>
          </View>
        </Card>
      </View>
    );
  })();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
      {body}
    </View>
  );
}

function Badge({ icon: Icon, text }: { icon: typeof IconLock; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.badge}>
      <Icon color={colors.primary} size={14} strokeWidth={2} />
      <Txt variant="micro" color="primary" weight={600}>
        {text}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center' },
  top: { alignItems: 'flex-end', paddingHorizontal: 12, minHeight: 48 },
  hidden: { opacity: 0 },
  // Pages must not draw over the Skip row or the dots.
  pager: { flex: 1, overflow: 'hidden' },
  page: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16, gap: 12 },
  stage: { borderRadius: 24, padding: 20, marginBottom: 20, minHeight: 240, justifyContent: 'center' },
  stageCompact: { padding: 14, marginBottom: 4, minHeight: 0 },
  actionsInScroll: { gap: 10, marginTop: 12, paddingBottom: 16 },
  nextSpace: { opacity: 0 },
  bottom: { paddingHorizontal: 24, paddingBottom: 16, gap: 10 },
  dots: { flexDirection: 'row', gap: 6, marginBottom: 6, minHeight: 12, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOn: { width: 22 },
  illusCol: { gap: 10 },
  illusCenter: { alignItems: 'center', gap: 14 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  fileCard: { alignSelf: 'stretch' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fileText: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
});
