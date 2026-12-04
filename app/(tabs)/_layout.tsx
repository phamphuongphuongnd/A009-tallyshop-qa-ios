import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import type { ColorValue } from 'react-native';

import { t } from '@/i18n';
import { router } from '@/services/router';
import { cancelIdleTasks, replaceIdleTasks } from '@/state/idleQueue';
import { IconAds, IconListings, IconOrders, IconOverview, IconPayouts, TabIcon, useTabBarOptions, type IconComponent } from '@/ui';

/**
 * 5C (B-21): the first visit to a tab mounts the whole screen (queries + first render ≈ 0.4–1 s of JS and 0.5–1 s of UI
 * thread on the A13). Once Overview's numbers are up, the other tabs are mounted off-screen one at a time through the idle
 * queue (React Navigation preload) — held until the first numbers, paused while the user touches the screen — so the first
 * tap on them only shows what is already built.
 */
const PRELOAD_TABS = ['/listings', '/orders', '/payouts', '/ads'] as const;
const PRELOAD_DELAY_MS = 2500;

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
  useEffect(() => {
    replaceIdleTasks(
      'tabPreload',
      PRELOAD_TABS.map((href) => ({
        priority: 8,
        run: () => {
          try {
            router.prefetch(href);
          } catch {
            // The tab navigator is not mounted (or the route is gone): nothing to warm up.
          }
        },
      })),
      PRELOAD_DELAY_MS,
    );
    return () => cancelIdleTasks('tabPreload');
  }, []);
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
