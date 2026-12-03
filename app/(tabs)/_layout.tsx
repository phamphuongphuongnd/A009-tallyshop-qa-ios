import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { t } from '@/i18n';
import { IconAds, IconListings, IconOrders, IconOverview, IconPayouts, TabIcon, useTabBarOptions, type IconComponent } from '@/ui';

/** Title, full-name accessibility label (labels may shrink at large text — B-08) and the mockup icon of one tab. */
function tab(title: string, Icon: IconComponent) {
  return {
    title,
    tabBarAccessibilityLabel: title,
    tabBarIcon: function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
      return <TabIcon icon={Icon} focused={focused} color={String(color)} />;
    },
  };
}

/**
 * product.md §4: five tabs — Overview (S-04) · Listings (S-06) · Orders (S-10) · Ads (S-15) · Payouts (S-17).
 * Owner: 1A / coordinator; each tab file only re-exports its group's screen. Look from the mockup (1D, src/ui/TabBar):
 * `surface` bar, icon in a `primary-soft` pill when active. The tab header (AppHeader: shop pill S-03, period S-05,
 * ⚙ S-22) and the "+" FAB are built inside each screen.
 */
export default function TabsLayout() {
  return (
    <Tabs screenOptions={useTabBarOptions()}>
      <Tabs.Screen name="index" options={tab(t('common:tabs.overview'), IconOverview)} />
      <Tabs.Screen name="listings" options={tab(t('common:tabs.listings'), IconListings)} />
      <Tabs.Screen name="orders" options={tab(t('common:tabs.orders'), IconOrders)} />
      <Tabs.Screen name="ads" options={tab(t('common:tabs.ads'), IconAds)} />
      <Tabs.Screen name="payouts" options={tab(t('common:tabs.payouts'), IconPayouts)} />
    </Tabs>
  );
}
