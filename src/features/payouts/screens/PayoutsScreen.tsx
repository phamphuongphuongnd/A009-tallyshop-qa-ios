/**
 * S-17 Payouts (tab 5) — product.md §5 S-17, mockup 11-payouts.png. Shared tab header without the period button
 * (Payouts are all time up to today) and the shared "+" menu (`@/features/shell`). Content from `usePayouts()`.
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { db } from '@/db/client';
import { GUIDE_LINKS, getArticle } from '@/features/guide/articles';
import { AddMenu, FAB_SPACE, TabScreenHeader, themeShopColor, useSnackbarAboveFab } from '@/features/shell';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { notifyInteraction } from '@/state';
import { useTheme } from '@/theme';
import { Content, Footer, showSnackbar } from '@/ui';

import { PayoutsBody } from '../components/PayoutsBody';
import { ReadErrorBoundary } from '../components/ReadErrorBoundary';
import { removeDeposit, restoreDeposit } from '../depositService';
import type { DepositRow } from '../payoutsView';
import { FIRST_LIMITS, usePayouts, type PayoutsLimits } from '../usePayouts';
import { PAGE_MORE } from '../payoutsView';

/** "Why Etsy holds your money" — the S-17 guide article (S-25a). */
const GUIDE_TITLE = getArticle(GUIDE_LINKS['S-17'])?.title ?? '';

function deleteWithUndo(d: DepositRow) {
  const removed = removeDeposit(db, Number(d.id));
  if (!removed) return;
  showSnackbar({
    message: t('payouts:s18.deleted'),
    actionLabel: t('common:actions.undo'),
    onAction: () => restoreDeposit(db, removed),
  });
}

function PayoutsContent() {
  // B-11: build 20 rows per list, more on demand; back to 20 when the shop changes.
  const [limits, setLimits] = useState<PayoutsLimits>(FIRST_LIMITS);
  const { view, sp } = usePayouts(limits);
  const [shopKey, setShopKey] = useState(sp.shopIds.join(','));
  if (shopKey !== sp.shopIds.join(',')) {
    setShopKey(sp.shopIds.join(','));
    setLimits(FIRST_LIMITS);
  }
  const shopColors = Object.fromEntries(sp.shops.map((s) => [String(s.id), themeShopColor(s.color)]));
  const shopId = sp.shop?.id;
  return (
    <>
      <TabScreenHeader sp={sp} showPeriod={false} />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: FAB_SPACE }]} keyboardShouldPersistTaps="handled">
        <Content>
          <PayoutsBody
            view={view}
            shopColors={shopColors}
            onOrderPress={(id) => router.push(routes.order(id))}
            onDepositPress={(d) => router.push(routes.depositEdit(d.id))}
            onDeleteDeposit={deleteWithUndo}
            onAddDeposit={() => router.push(routes.depositNew({ shopId }))}
            onShowMoreOrders={() => setLimits((l) => ({ ...l, orders: l.orders + PAGE_MORE }))}
            onShowMoreDeposits={() => setLimits((l) => ({ ...l, deposits: l.deposits + PAGE_MORE }))}
            onImportDeposits={() => router.push(routes.importStart({ kind: 'deposits', shopId }))}
            onShopPress={(id) => sp.setShop(Number(id))}
            onChangeStart={() => router.push(shopId !== undefined ? routes.shopEdit(shopId) : routes.shops())}
            guide={{ label: GUIDE_TITLE, onPress: () => router.push(routes.guideArticle(GUIDE_LINKS['S-17'])) }}
          />
          <Footer />
        </Content>
      </ScrollView>
      <AddMenu sp={sp} />
    </>
  );
}

export default function PayoutsScreen() {
  const { colors } = useTheme();
  // Snackbar (deposit Undo) above the tab bar AND the FAB (B-05).
  useSnackbarAboveFab();
  return (
    <SafeAreaView
      id="S-17"
      edges={['top']}
      style={[styles.root, { backgroundColor: colors.bg }]}
      // Work done ahead (2C idle queue) waits while the user touches / scrolls, and 1 s after (as ScreenFrame does).
      onTouchStart={notifyInteraction}
      onTouchEnd={notifyInteraction}
    >
      <View style={styles.root}>
        <ReadErrorBoundary>
          <PayoutsContent />
        </ReadErrorBoundary>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingTop: 4 },
});
