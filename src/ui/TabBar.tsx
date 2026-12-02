import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { font, useTheme } from '@/theme';

import { IconAds, IconListings, IconOrders, IconOverview, IconPayouts, type IconComponent } from './icons';
import { Txt } from './Txt';

/** The five tabs (TabBar.md) in order, with their mockup icons. Route names are app/(tabs) files. */
export const TABS: readonly { route: 'index' | 'listings' | 'orders' | 'ads' | 'payouts'; icon: IconComponent; label: () => string }[] = [
  { route: 'index', icon: IconOverview, label: () => t('common:tabs.overview') },
  { route: 'listings', icon: IconListings, label: () => t('common:tabs.listings') },
  { route: 'orders', icon: IconOrders, label: () => t('common:tabs.orders') },
  { route: 'ads', icon: IconAds, label: () => t('common:tabs.ads') },
  { route: 'payouts', icon: IconPayouts, label: () => t('common:tabs.payouts') },
];

/** Tab icon inside the 56×30 pill — `primary-soft` behind the active tab (`.tab .ti`). */
export function TabIcon({ icon: Icon, focused, color }: { icon: IconComponent; focused: boolean; color: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.ti, { backgroundColor: focused ? colors.primarySoft : 'transparent' }]}>
      <Icon color={color} size={22} strokeWidth={2} />
    </View>
  );
}

/**
 * Tabs `screenOptions` for the mockup tab bar: `surface`, `border` top line, 62 + bottom inset, labels 11/600 muted /
 * `primary`. `<Tabs screenOptions={useTabBarOptions()}>` and per tab `tabBarIcon: (p) => <TabIcon icon={…} {...p} />`.
 * Labels scale with the phone's text size (wrapping is avoided by the short words).
 */
export function useTabBarOptions() {
  const { colors, size } = useTheme();
  const insets = useSafeAreaInsets();
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.inkMuted,
    tabBarStyle: {
      backgroundColor: colors.surface,
      borderTopColor: colors.border,
      borderTopWidth: 1,
      height: size.tabbarH + insets.bottom,
      paddingTop: 6,
      paddingBottom: insets.bottom,
      elevation: 0,
    },
    tabBarItemStyle: { paddingTop: 0, paddingBottom: 6, gap: 3 },
    tabBarLabelStyle: font(600, 11, 14),
    tabBarAllowFontScaling: true,
    sceneStyle: { backgroundColor: colors.bg },
  } as const;
}

/** Static tab bar for the gallery (same look as the live one). */
export function TabBarPreview({ active }: { active: (typeof TABS)[number]['route'] }) {
  const { colors, size } = useTheme();
  return (
    <View style={[styles.bar, { minHeight: size.tabbarH, backgroundColor: colors.surface, borderTopColor: colors.border }]}>
      {TABS.map((tab) => {
        const on = tab.route === active;
        const c = on ? colors.primary : colors.inkMuted;
        return (
          <View key={tab.route} style={styles.tab} accessible accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={tab.label()}>
            <TabIcon icon={tab.icon} focused={on} color={c} />
            <Txt numberOfLines={1} style={[font(600, 11, 14), { color: c }]}>
              {tab.label()}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  ti: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 6, paddingBottom: 6, paddingHorizontal: 4 },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
});
