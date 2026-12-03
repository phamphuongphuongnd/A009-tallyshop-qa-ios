import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { font, useTheme, type ShopColor } from '@/theme';

import { IconButton, TextButton } from './Button';
import { IconAllShops, IconBack, IconChevronDown, IconSettings } from './icons';
import { TOUCH_MIN, useLayoutInfo } from './layout';
import { Txt } from './Txt';

/** B-109: text in the shop pill and the period button stops growing here (pills, not content). */
export const HEADER_PILL_MAX_SCALE = 1.5;

/** The selected shop, or `'all'` for All shops (layers icon instead of the dot). */
export type HeaderShop = { name: string; color: ShopColor } | 'all';

/**
 * AppHeader.md — top of every tab: shop pill (dot + name + chevron → shop switcher), period button ("Nov 2026 ▾" →
 * period picker; omitted on Payouts) and the Settings gear. The pill truncates long names; the whole pill is the
 * touch target (40 look in a 48 frame). Insets are the screen's job.
 */
export function AppHeader({
  shop,
  period,
  onShopPress,
  onPeriodPress,
  onSettingsPress,
}: {
  shop: HeaderShop;
  /** "Nov 2026"; undefined hides the period button (Payouts). */
  period?: string;
  onShopPress?: () => void;
  onPeriodPress?: () => void;
  onSettingsPress?: () => void;
}) {
  const { colors, radius } = useTheme();
  const name = shop === 'all' ? t('common:allShops') : shop.name;
  const large = useLayoutInfo().stacked;
  return (
    <View style={styles.hdr}>
      {/*
        B-08: pill + period sit in a wrapping row. When both don't fit (200 % text, 320 dp, long shop name) the period
        moves to its own line under the pill instead of either being cut to "Import ..", "Nov 20…". The period text is
        never truncated. B-109: the pill text stops growing at ×1.5 (AX3 made the pills a third of the screen) and the
        shop name stays on one line ("…" when long) — the full name is in the accessibilityLabel.
      */}
      <View style={styles.pills}>
        <Pressable
          onPress={onShopPress}
          accessibilityRole="button"
          accessibilityLabel={t('ui:header.shopA11y', { name })}
          accessibilityHint={t('ui:header.shopHint')}
          style={styles.shopFrame}
        >
          {({ pressed }) => (
            <View
              style={[
                styles.pill,
                !large && styles.pillCap,
                { backgroundColor: pressed ? colors.surface2 : colors.surface, borderColor: colors.border, borderRadius: radius.pill },
              ]}
            >
              {shop === 'all' ? (
                <IconAllShops color={colors.ink} size={18} strokeWidth={2} />
              ) : (
                <View style={[styles.dot, { backgroundColor: colors[shop.color] }]} />
              )}
              <Txt numberOfLines={1} maxFontSizeMultiplier={HEADER_PILL_MAX_SCALE} style={[font(600, 15, 20), styles.pillText]}>
                {name}
              </Txt>
              <IconChevronDown color={colors.ink} size={18} strokeWidth={2} />
            </View>
          )}
        </Pressable>
        {period ? (
          <Pressable
            onPress={onPeriodPress}
            accessibilityRole="button"
            accessibilityLabel={t('ui:header.periodA11y', { period })}
            accessibilityHint={t('ui:header.periodHint')}
            style={styles.periodFrame}
          >
            {({ pressed }) => (
              <View style={[styles.period, { backgroundColor: pressed ? colors.border : colors.surface2, borderRadius: radius.pill }]}>
                <Txt maxFontSizeMultiplier={HEADER_PILL_MAX_SCALE} style={font(600, 14, 18)}>
                  {period}
                </Txt>
                <IconChevronDown color={colors.ink} size={18} strokeWidth={2} />
              </View>
            )}
          </Pressable>
        ) : null}
      </View>
      <IconButton icon={IconSettings} accessibilityLabel={t('ui:header.settings')} onPress={onSettingsPress} />
    </View>
  );
}

/**
 * Nav bar of detail / editor screens (`.nav`): back chevron, title 20/600, optional text action ("Save", muted
 * "Cancel"). Min height 52.
 */
export function NavBar({
  title,
  onBack,
  action,
  onAction,
  actionTone = 'primary',
  actionDisabled,
}: {
  title: string;
  onBack?: () => void;
  action?: string;
  onAction?: () => void;
  actionTone?: 'primary' | 'muted';
  actionDisabled?: boolean;
}) {
  return (
    <View style={styles.nav}>
      {onBack ? <IconButton icon={IconBack} accessibilityLabel={t('common:actions.back')} onPress={onBack} /> : null}
      <Txt variant="title" accessibilityRole="header" style={[styles.title, !onBack && { marginLeft: 12 }]}>
        {title}
      </Txt>
      {action ? <TextButton label={action} tone={actionTone} onPress={onAction} disabled={actionDisabled} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hdr: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 2, paddingBottom: 6, paddingLeft: 16, paddingRight: 8 },
  pills: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  shopFrame: { minHeight: TOUCH_MIN, justifyContent: 'center', flexShrink: 1, maxWidth: '100%' },
  periodFrame: { minHeight: TOUCH_MIN, justifyContent: 'center', flexShrink: 0, marginLeft: 'auto' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingHorizontal: 12, paddingVertical: 4, borderWidth: 1 },
  pillCap: { maxWidth: 220 },
  pillText: { flexShrink: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  period: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40, paddingLeft: 12, paddingRight: 8 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2, paddingRight: 8, paddingBottom: 8, paddingLeft: 4, minHeight: 52 },
  title: { flex: 1, letterSpacing: -0.2 },
});
