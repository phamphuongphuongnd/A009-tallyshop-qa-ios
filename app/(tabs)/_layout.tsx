import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { t } from '@/i18n';
import { IconAds, IconListings, IconOrders, IconOverview, IconPayouts, TabIcon, useTabBarOptions, type IconComponent } from '@/ui';

function icon(Icon: IconComponent) {
  return function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <TabIcon icon={Icon} focused={focused} color={String(color)} />;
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
      <Tabs.Screen name="index" options={{ title: t('common:tabs.overview'), tabBarIcon: icon(IconOverview) }} />
      <Tabs.Screen name="listings" options={{ title: t('common:tabs.listings'), tabBarIcon: icon(IconListings) }} />
      <Tabs.Screen name="orders" options={{ title: t('common:tabs.orders'), tabBarIcon: icon(IconOrders) }} />
      <Tabs.Screen name="ads" options={{ title: t('common:tabs.ads'), tabBarIcon: icon(IconAds) }} />
      <Tabs.Screen name="payouts" options={{ title: t('common:tabs.payouts'), tabBarIcon: icon(IconPayouts) }} />
    </Tabs>
  );
}
