/**
 * Tab shell shared by the 5 tabs (owner 2C, product.md §4): `TabScreenHeader` (shop pill → S-03, period → S-05,
 * ⚙ → S-22) and `AddMenu` (the "+" FAB + menu; "Which shop?" first in All shops). Typical tab screen:
 *   <SafeAreaView edges={['top']}>                  // root View carries id="S-xx"
 *     <TabScreenHeader />                           // Payouts: <TabScreenHeader showPeriod={false} />
 *     <ScrollView contentContainerStyle={{ paddingBottom: FAB_SPACE }}>…</ScrollView>
 *     <AddMenu />
 *   </SafeAreaView>
 * plus `useSnackbarAboveFab()` (Undo snackbar above the FAB, B-05), `<FabClear>` around an EmptyState with buttons
 * (B-101) and `<TabLoading>` for the first frame before the numbers (`usePeriodViewReady()`, perf round 2). `TabHeader` / `AddFab` are the older names (same components).
 */
export { TabScreenHeader, TabScreenHeader as TabHeader, headerShop } from './TabScreenHeader';
export { ADD_ACTIONS, AddMenu, AddMenu as AddFab, FAB_SPACE, addActionHref, type AddAction } from './AddMenu';
export { themeShopColor } from './shopColor';
export { FAB_MARGIN, SNACK_GAP, snackOffsetAboveFab, useSnackbarAboveFab } from './snackOffset';
export { FabClear, fabClearInset } from './FabClear';
export { TabLoading } from './TabLoading';
export { useAfterTransition } from './afterTransition';
export { SwipeRow } from '@/features/profit/components/SwipeRow';
