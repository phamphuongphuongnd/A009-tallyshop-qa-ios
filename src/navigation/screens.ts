import type { Href } from 'expo-router';

import { t } from '@/i18n';
import { routes } from '@/routes';

/**
 * Every screen of product.md §5: owner session (PLAN.md Phase 2), route file(s) under app/, the screen component under
 * src/features/, and a sample link (id 1 — used by the placeholder's jump list and by tests).
 * Route files are thin shells: Phase 2 sessions edit their src/features/<area>/** and, if needed, the route files of
 * their own app/ folder. Root layout, tab layout and this table belong to 1A / the coordinator.
 * Ids besides S-01…S-27: S-02a Manage shops, S-14a…S-14d the 4 import steps, S-19a / S-20a editors, S-25a one article.
 */
type Owner = '2A' | '2B' | '2C' | '2D' | '2E';

export type ScreenInfo = {
  owner: Owner;
  routes: readonly string[];
  screen: string;
  sample: Href;
  title: () => string;
};

export const SCREENS = {
  'S-01': {
    owner: '2E',
    routes: ['app/onboarding/index.tsx'],
    screen: 'src/features/onboarding/screens/OnboardingScreen.tsx',
    sample: routes.onboarding(),
    title: () => t('system:s01.title'),
  },
  'S-02': {
    owner: '2A',
    routes: ['app/shops/new.tsx', 'app/shops/[id]/edit.tsx'],
    screen: 'src/features/shops/screens/ShopEditorScreen.tsx',
    sample: routes.shopNew({ first: true }),
    title: () => t('listings:s02.title'),
  },
  'S-02a': {
    owner: '2A',
    routes: ['app/shops/index.tsx'],
    screen: 'src/features/shops/screens/ManageShopsScreen.tsx',
    sample: routes.shops(),
    title: () => t('listings:s02a.title'),
  },
  'S-03': {
    owner: '2A',
    routes: ['app/shops/switch.tsx'],
    screen: 'src/features/shops/screens/ShopSwitcherScreen.tsx',
    sample: routes.shopSwitcher(),
    title: () => t('listings:s03.title'),
  },
  'S-04': {
    owner: '2C',
    routes: ['app/(tabs)/index.tsx'],
    screen: 'src/features/overview/screens/OverviewScreen.tsx',
    sample: routes.overview(),
    title: () => t('profit:s04.title'),
  },
  'S-05': {
    owner: '2C',
    routes: ['app/period.tsx'],
    screen: 'src/features/period/screens/PeriodPickerScreen.tsx',
    sample: routes.period(),
    title: () => t('profit:s05.title'),
  },
  'S-06': {
    owner: '2A',
    routes: ['app/(tabs)/listings.tsx'],
    screen: 'src/features/listings/screens/ListingsScreen.tsx',
    sample: routes.listings(),
    title: () => t('listings:s06.title'),
  },
  'S-07': {
    owner: '2A',
    routes: ['app/listings/[id]/index.tsx'],
    screen: 'src/features/listings/screens/ListingDetailScreen.tsx',
    sample: routes.listing(1),
    title: () => t('listings:s07.title'),
  },
  'S-08': {
    owner: '2A',
    routes: ['app/listings/new.tsx', 'app/listings/[id]/edit.tsx'],
    screen: 'src/features/listings/screens/ListingEditorScreen.tsx',
    sample: routes.listingEdit(1),
    title: () => t('listings:s08.title'),
  },
  'S-09': {
    owner: '2A',
    routes: ['app/listings/[id]/costs.tsx'],
    screen: 'src/features/listings/screens/UnitCostHistoryScreen.tsx',
    sample: routes.unitCosts(1),
    title: () => t('listings:s09.title'),
  },
  'S-10': {
    owner: '2B',
    routes: ['app/(tabs)/orders.tsx'],
    screen: 'src/features/orders/screens/OrdersScreen.tsx',
    sample: routes.orders(),
    title: () => t('orders:s10.title'),
  },
  'S-11': {
    owner: '2B',
    routes: ['app/orders/new.tsx', 'app/orders/[id]/edit.tsx'],
    screen: 'src/features/orders/screens/OrderEditorScreen.tsx',
    sample: routes.orderEdit(1),
    title: () => t('orders:s11.title'),
  },
  'S-12': {
    owner: '2B',
    routes: ['app/orders/[id]/index.tsx'],
    screen: 'src/features/orders/screens/OrderDetailScreen.tsx',
    sample: routes.order(1),
    title: () => t('orders:s12.title'),
  },
  'S-13': {
    owner: '2B',
    routes: ['app/orders/[id]/refund.tsx'],
    screen: 'src/features/refunds/screens/RefundScreen.tsx',
    sample: routes.refund(1),
    title: () => t('orders:s13.title'),
  },
  'S-14a': {
    owner: '2B',
    routes: ['app/import/index.tsx'],
    screen: 'src/features/import/screens/ImportChooseScreen.tsx',
    sample: routes.importStart(),
    title: () => t('orders:s14a.title'),
  },
  'S-14b': {
    owner: '2B',
    routes: ['app/import/preview.tsx'],
    screen: 'src/features/import/screens/ImportPreviewScreen.tsx',
    sample: routes.importPreview(),
    title: () => t('orders:s14b.title'),
  },
  'S-14c': {
    owner: '2B',
    routes: ['app/import/match.tsx'],
    screen: 'src/features/import/screens/ImportMatchScreen.tsx',
    sample: routes.importMatch(),
    title: () => t('orders:s14c.title'),
  },
  'S-14d': {
    owner: '2B',
    routes: ['app/import/done.tsx'],
    screen: 'src/features/import/screens/ImportDoneScreen.tsx',
    sample: routes.importDone(),
    title: () => t('orders:s14d.title'),
  },
  'S-15': {
    owner: '2C',
    routes: ['app/(tabs)/ads.tsx'],
    screen: 'src/features/ads/screens/AdsScreen.tsx',
    sample: routes.ads(),
    title: () => t('profit:s15.title'),
  },
  'S-16': {
    owner: '2C',
    routes: ['app/ads/new.tsx', 'app/ads/[id]/edit.tsx'],
    screen: 'src/features/ads/screens/AdSpendEditorScreen.tsx',
    sample: routes.adSpendNew(),
    title: () => t('profit:s16.title'),
  },
  'S-17': {
    owner: '2D',
    routes: ['app/(tabs)/payouts.tsx'],
    screen: 'src/features/payouts/screens/PayoutsScreen.tsx',
    sample: routes.payouts(),
    title: () => t('payouts:s17.title'),
  },
  'S-18': {
    owner: '2D',
    routes: ['app/payouts/deposits/new.tsx', 'app/payouts/deposits/[id].tsx'],
    screen: 'src/features/payouts/screens/DepositEditorScreen.tsx',
    sample: routes.depositNew(),
    title: () => t('payouts:s18.title'),
  },
  'S-19': {
    owner: '2A',
    routes: ['app/settings/overheads/index.tsx'],
    screen: 'src/features/overheads/screens/OverheadsScreen.tsx',
    sample: routes.overheads(),
    title: () => t('listings:s19.title'),
  },
  'S-19a': {
    owner: '2A',
    routes: ['app/settings/overheads/new.tsx', 'app/settings/overheads/[id].tsx'],
    screen: 'src/features/overheads/screens/OverheadEditorScreen.tsx',
    sample: routes.overheadEdit(1),
    title: () => t('listings:s19a.title'),
  },
  'S-20': {
    owner: '2A',
    routes: ['app/settings/fees/index.tsx'],
    screen: 'src/features/fees/screens/FeeSchedulesScreen.tsx',
    sample: routes.feeSchedules(1),
    title: () => t('listings:s20.title'),
  },
  'S-20a': {
    owner: '2A',
    routes: ['app/settings/fees/new.tsx', 'app/settings/fees/[id].tsx'],
    screen: 'src/features/fees/screens/FeeScheduleEditorScreen.tsx',
    sample: routes.feeScheduleEdit(1),
    title: () => t('listings:s20a.title'),
  },
  'S-21': {
    owner: '2D',
    routes: ['app/reports/index.tsx'],
    screen: 'src/features/reports/screens/ReportsScreen.tsx',
    sample: routes.reports(),
    title: () => t('payouts:s21.title'),
  },
  'S-22': {
    owner: '2E',
    routes: ['app/settings/index.tsx'],
    screen: 'src/features/settings/screens/SettingsScreen.tsx',
    sample: routes.settings(),
    title: () => t('system:s22.title'),
  },
  'S-23': {
    owner: '2E',
    routes: ['app/settings/backup.tsx'],
    screen: 'src/features/settings/screens/BackupScreen.tsx',
    sample: routes.backup(),
    title: () => t('system:s23.title'),
  },
  'S-24': {
    owner: '2E',
    routes: ['app/settings/app-lock.tsx'],
    screen: 'src/features/settings/screens/AppLockScreen.tsx',
    sample: routes.appLock(),
    title: () => t('system:s24.title'),
  },
  'S-25': {
    owner: '2E',
    routes: ['app/guide/index.tsx'],
    screen: 'src/features/guide/screens/GuideScreen.tsx',
    sample: routes.guide(),
    title: () => t('guide:s25.title'),
  },
  'S-25a': {
    owner: '2E',
    routes: ['app/guide/[slug].tsx'],
    screen: 'src/features/guide/screens/GuideArticleScreen.tsx',
    sample: routes.guideArticle('how-profit'),
    title: () => t('guide:s25a.title'),
  },
  'S-26': {
    owner: '2E',
    routes: ['app/settings/legal.tsx'],
    screen: 'src/features/settings/screens/LegalScreen.tsx',
    sample: routes.legal(),
    title: () => t('system:s26.title'),
  },
  'S-27': {
    owner: '2E',
    routes: ['app/settings/delete-all.tsx'],
    screen: 'src/features/settings/screens/DeleteAllScreen.tsx',
    sample: routes.deleteAll(),
    title: () => t('system:s27.title'),
  },
} as const satisfies Record<string, ScreenInfo>;

export type ScreenId = keyof typeof SCREENS;
export const SCREEN_IDS = Object.keys(SCREENS) as ScreenId[];
