import { StyleSheet, useWindowDimensions, View, type ColorValue } from 'react-native';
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
 * B-08: tab labels grow with the phone's text size only up to ×1.3 (11 → 14.3 px) and shrink to fit the tab width
 * (5 tabs on 320 dp), so "Overview / Listings / Orders / Payouts" are never cut to "Overv…". Each tab still has its
 * full name as accessibilityLabel (screen readers, large-text users), and the bar grows with the label.
 */
export const TAB_LABEL_MAX_SCALE = 1.3;

/** Bar height without the bottom inset: 62 at 100 %, + the label's extra line height up to ×1.3. Pure. */
export function tabBarHeight(fontScale: number, base: number): number {
  const s = Math.min(Math.max(fontScale, 1), TAB_LABEL_MAX_SCALE);
  return Math.round(base + 14 * (s - 1));
}

/** Tab label (11/600): capped scale, one line, shrinks to fit instead of "…". */
export function TabLabel({ color, children }: { color: ColorValue; children: string }) {
  return (
    <Txt
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      maxFontSizeMultiplier={TAB_LABEL_MAX_SCALE}
      importantForAccessibility="no"
      style={[font(600, 11, 14), styles.label, { color: String(color) }]}
    >
      {children}
    </Txt>
  );
}

/**
 * Tabs `screenOptions` for the mockup tab bar: `surface`, `border` top line, 62 + bottom inset, labels 11/600 muted /
 * `primary`. `<Tabs screenOptions={useTabBarOptions()}>` and per tab `tabBarIcon: (p) => <TabIcon icon={…} {...p} />`.
 * Labels: `TabLabel` (scale capped at ×1.3, shrink-to-fit); the layout sets `tabBarAccessibilityLabel` per tab.
 */
export function useTabBarOptions() {
  const { colors, size } = useTheme();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.inkMuted,
    tabBarStyle: {
      backgroundColor: colors.surface,
      borderTopColor: colors.border,
      borderTopWidth: 1,
      height: tabBarHeight(fontScale, size.tabbarH) + insets.bottom,
      paddingTop: 6,
      paddingBottom: insets.bottom,
      elevation: 0,
    },
    tabBarItemStyle: { paddingTop: 0, paddingBottom: 6, gap: 3 },
    tabBarLabel: renderTabLabel,
    sceneStyle: { backgroundColor: colors.bg },
  } as const;
}

function renderTabLabel({ color, children }: { color: ColorValue; children: string }) {
  return <TabLabel color={color}>{children}</TabLabel>;
}

/** Static tab bar for the gallery (same look as the live one). */
export function TabBarPreview({ active }: { active: (typeof TABS)[number]['route'] }) {
  const { colors, size } = useTheme();
  const { fontScale } = useWindowDimensions();
  return (
    <View style={[styles.bar, { minHeight: tabBarHeight(fontScale, size.tabbarH), backgroundColor: colors.surface, borderTopColor: colors.border }]}>
      {TABS.map((tab) => {
        const on = tab.route === active;
        const c = on ? colors.primary : colors.inkMuted;
        return (
          <View key={tab.route} style={styles.tab} accessible accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={tab.label()}>
            <TabIcon icon={tab.icon} focused={on} color={c} />
            <TabLabel color={c}>{tab.label()}</TabLabel>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  ti: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 6, paddingBottom: 6, paddingHorizontal: 4 },
  tab: { flex: 1, alignItems: 'center', gap: 3, minWidth: 0 },
  label: { textAlign: 'center', alignSelf: 'stretch', paddingHorizontal: 2 },
});
