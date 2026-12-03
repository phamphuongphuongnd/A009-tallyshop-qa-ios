import { useSyncExternalStore } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { font, useTheme } from '@/theme';

import { IconAds, IconListings, IconOrders, IconOverview, IconPayouts, type IconComponent } from './icons';
import { TAB_LABEL_BASE, estimateWidestAtBase, tabBarHeight, tabLabelFont, type TabLabelFont } from './tabLabel';
import { Txt } from './Txt';

/** The five tabs (TabBar.md) in order, with their mockup icons. Route names are app/(tabs) files. */
export const TABS: readonly { route: 'index' | 'listings' | 'orders' | 'ads' | 'payouts'; icon: IconComponent; label: () => string }[] = [
  { route: 'index', icon: IconOverview, label: () => t('common:tabs.overview') },
  { route: 'listings', icon: IconListings, label: () => t('common:tabs.listings') },
  { route: 'orders', icon: IconOrders, label: () => t('common:tabs.orders') },
  { route: 'ads', icon: IconAds, label: () => t('common:tabs.ads') },
  { route: 'payouts', icon: IconPayouts, label: () => t('common:tabs.payouts') },
];

/** Tab icon inside the 56×30 pill — `primary-soft` behind the active tab (`.tab .ti`); narrower when the tab is. */
export function TabIcon({ icon: Icon, focused, color }: { icon: IconComponent; focused: boolean; color: string }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  return (
    <View style={[styles.ti, { width: Math.min(56, width / TABS.length - 10), backgroundColor: focused ? colors.primarySoft : 'transparent' }]}>
      <Icon color={color} size={22} strokeWidth={2} />
    </View>
  );
}

// ---- B-30: width of the widest label at 11 px, measured once on the device (hidden Text, onTextLayout).
let measuredWidest: number | null = null;
const probeListeners = new Set<() => void>();
const subscribeProbe = (l: () => void) => {
  probeListeners.add(l);
  return () => probeListeners.delete(l);
};
function recordLabelWidth(w: number | undefined) {
  if (!w || !Number.isFinite(w) || (measuredWidest != null && w <= measuredWidest)) return;
  measuredWidest = w;
  probeListeners.forEach((l) => l());
}

/**
 * Invisible, unconstrained (1000 wide, no line limit) copies of the five labels at the base size — their measured
 * line widths give the real widest label for the font on this device. Rendered only until measured.
 */
function TabLabelProbe() {
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.probe}>
      {TABS.map((tab) => (
        <Text
          key={tab.route}
          allowFontScaling={false}
          style={font(600, TAB_LABEL_BASE, 14)}
          onTextLayout={(e) => recordLabelWidth(Math.max(0, ...e.nativeEvent.lines.map((l) => l.width)))}
        >
          {tab.label()}
        </Text>
      ))}
    </View>
  );
}

/** Label font for the current window: tab = window / 5; widest label measured (estimate until then). */
function useTabLabelFont(): TabLabelFont & { measured: boolean } {
  const { width, fontScale } = useWindowDimensions();
  const widest = useSyncExternalStore(subscribeProbe, () => measuredWidest);
  const f = tabLabelFont(width / TABS.length, fontScale, widest ?? estimateWidestAtBase(TABS.map((tab) => tab.label())));
  return { ...f, measured: widest != null };
}

/**
 * Tab label (600): one size for all five, chosen so the widest fits the real room of a tab — never "Overv…" /
 * "Overvie" (B-08, B-30). The size already includes the phone's text scale (capped ×1.3), so OS scaling is off; tabs
 * carry their full name as accessibilityLabel.
 */
export function TabLabel({ color, children }: { color: ColorValue; children: string }) {
  const f = useTabLabelFont();
  return (
    <>
      <Txt
        numberOfLines={1}
        allowFontScaling={false}
        importantForAccessibility="no"
        style={[font(600, f.fontSize, f.lineHeight), styles.label, { color: String(color) }]}
      >
        {children}
      </Txt>
      {f.measured ? null : <TabLabelProbe />}
    </>
  );
}

/**
 * Tabs `screenOptions` for the mockup tab bar: `surface`, `border` top line, 62 + bottom inset, labels 11/600 muted /
 * `primary`. `<Tabs screenOptions={useTabBarOptions()}>` and per tab `tabBarIcon: (p) => <TabIcon icon={…} {...p} />`.
 * Labels: `TabLabel` (scale capped at ×1.3, one size that fits the real room of a tab); the layout sets `tabBarAccessibilityLabel` per tab.
 */
export function useTabBarOptions() {
  const { colors, size } = useTheme();
  const insets = useSafeAreaInsets();
  const label = useTabLabelFont();
  return {
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.inkMuted,
    tabBarStyle: {
      backgroundColor: colors.surface,
      borderTopColor: colors.border,
      borderTopWidth: 1,
      height: tabBarHeight(label.lineHeight, size.tabbarH) + insets.bottom,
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
  const label = useTabLabelFont();
  return (
    <View style={[styles.bar, { minHeight: tabBarHeight(label.lineHeight, size.tabbarH), backgroundColor: colors.surface, borderTopColor: colors.border }]}>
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
  ti: { height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  // Same room as the live tab: react-navigation's button pads 5 on each side.
  bar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 6, paddingBottom: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 3, minWidth: 0, paddingHorizontal: 5 },
  probe: { position: 'absolute', left: 0, top: 0, width: 1000, opacity: 0 },
  label: { textAlign: 'center', alignSelf: 'stretch', paddingHorizontal: 2, includeFontPadding: false },
});
