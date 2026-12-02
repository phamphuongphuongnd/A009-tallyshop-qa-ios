import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { t } from '@/i18n';
import { font, useTheme } from '@/theme';

import { TextButton } from './Button';
import { IconChevronRight, type IconComponent } from './icons';
import { TOUCH_MIN, useLayoutInfo } from './layout';
import { Txt } from './Txt';

/** default (16 padding) · tight (12) · flush (0, rows inside) · warn / ok / bad = tinted cards without border. */
export type CardVariant = 'default' | 'tight' | 'flush' | 'warn' | 'ok' | 'bad';

/** Card on `bg`: `surface`, `border` hairline, radius 16, `shadow-card` (none in dark). */
export function Card({
  variant = 'default',
  onPress,
  accessibilityLabel,
  style,
  children,
}: {
  variant?: CardVariant;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { colors, radius, shadows } = useTheme();
  const tint = variant === 'warn' ? colors.warnSoft : variant === 'ok' ? colors.profitSoft : variant === 'bad' ? colors.lossSoft : null;
  const box: ViewStyle = {
    backgroundColor: tint ?? colors.surface,
    borderColor: tint ? 'transparent' : colors.border,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: variant === 'flush' ? 0 : variant === 'tight' || tint ? 12 : 16,
    overflow: variant === 'flush' ? 'hidden' : undefined,
    boxShadow: tint ? undefined : shadows.card,
  };
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [box, pressed && { backgroundColor: colors.surface2 }, style]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[box, style]}>{children}</View>;
}

/** Section header (`.sec-h`): 17/600 title, optional "See all" link on the right. */
export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sec}>
      <Txt variant="headline" accessibilityRole="header" style={{ flexShrink: 1 }}>
        {title}
      </Txt>
      {action ? <TextButton label={action} size="sm" onPress={onAction} /> : null}
    </View>
  );
}

/** Overline (`.over`): 11/600 uppercase muted, letter-spaced. */
export function Overline({ children }: { children: string }) {
  return (
    <Txt variant="micro" color="inkMuted" style={styles.over} accessibilityRole="header">
      {children.toUpperCase()}
    </Txt>
  );
}

/** A list card (`.list`): rows separated by `border` lines. Pass ListRow / KeyValue children. */
export function ListGroup({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors, radius } = useTheme();
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.card }, style]}>
      {items.map((child, i) => (
        <Fragment key={child.key ?? i}>
          {i > 0 ? <View style={{ height: 1, backgroundColor: colors.border }} /> : null}
          {child}
        </Fragment>
      ))}
    </View>
  );
}

export interface ListRowProps {
  title: string;
  subtitle?: string;
  /** Right side: text value (tabular) or any node (Money, Switch, chip). */
  value?: ReactNode;
  /** 34 `surface-2` tile with a `primary` icon. */
  icon?: IconComponent;
  /** Leading node instead of an icon tile (shop dot, radio). */
  leading?: ReactNode;
  chevron?: boolean;
  /** `.row.sel` — primary-soft fill. */
  selected?: boolean;
  /** `.row.total` — bold on surface-2. */
  total?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

/** List row (`.row`): ≥ 52 high, 12/14 padding. From 130 % text the value moves under the title. */
export function ListRow({ title, subtitle, value, icon: Icon, leading, chevron, selected, total, onPress, accessibilityLabel, accessibilityHint }: ListRowProps) {
  const { colors } = useTheme();
  const { stacked } = useLayoutInfo();
  const valueNode =
    value == null ? null : typeof value === 'string' ? (
      <Txt style={[total ? font(700, 15, 20) : font(400, 15, 20), { fontVariant: ['tabular-nums'] }]}>{value}</Txt>
    ) : (
      value
    );
  const body = (pressed: boolean) => (
    <View
      style={[
        styles.row,
        { backgroundColor: pressed ? colors.surface2 : selected ? colors.primarySoft : total ? colors.surface2 : 'transparent' },
      ]}
    >
      {Icon ? (
        <View style={[styles.ic, { backgroundColor: colors.surface2 }]}>
          <Icon color={colors.primary} size={20} strokeWidth={2} />
        </View>
      ) : (
        leading
      )}
      <View style={styles.grow}>
        <Txt style={total ? font(700, 15, 20) : font(500, 15, 20)}>{title}</Txt>
        {subtitle ? <Txt style={[font(400, 12.5, 17), { color: colors.inkMuted }]}>{subtitle}</Txt> : null}
        {stacked && valueNode ? <View style={styles.under}>{valueNode}</View> : null}
      </View>
      {!stacked && valueNode ? <View style={styles.right}>{valueNode}</View> : null}
      {chevron ? <IconChevronRight color={colors.inkMuted} size={20} strokeWidth={2} /> : null}
    </View>
  );
  if (!onPress) return body(false);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} accessibilityState={{ selected: !!selected }}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

/**
 * Key-value line (`.kv`) inside a card: label left (muted with `muted`), amount right. `sub` = indented detail line;
 * `total` = bold. From 130 % text the value goes under its label.
 */
export function KeyValue({ label, value, muted, sub, total, first }: { label: string; value: ReactNode; muted?: boolean; sub?: boolean; total?: boolean; first?: boolean }) {
  const { colors } = useTheme();
  const { stacked } = useLayoutInfo();
  const size = sub ? font(400, 13.5, 19) : total ? font(700, 15.5, 21) : font(400, 14.5, 20);
  return (
    <View
      style={[
        stacked ? styles.kvStacked : styles.kv,
        { paddingVertical: sub ? 5 : 9, paddingLeft: sub ? 14 : 0, borderTopWidth: first || sub ? 0 : 1, borderTopColor: colors.border },
      ]}
    >
      <Txt style={[size, { color: muted || sub ? colors.inkMuted : colors.ink, flexShrink: 1 }]}>{label}</Txt>
      {typeof value === 'string' ? <Txt style={[size, { color: sub ? colors.inkMuted : colors.ink, fontVariant: ['tabular-nums'] }]}>{value}</Txt> : value}
    </View>
  );
}

/** Number-screen footer (README): "Just math — not financial or tax advice." */
export function Footer({ text }: { text?: string }) {
  return (
    <Txt style={[font(400, 12, 16), styles.foot]} color="inkMuted" align="center">
      {text ?? t('common:justMath')}
    </Txt>
  );
}

const styles = StyleSheet.create({
  sec: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 8, marginHorizontal: 2, minHeight: TOUCH_MIN },
  over: { letterSpacing: 0.66, marginTop: 6, marginHorizontal: 2 },
  list: { borderWidth: 1, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 52 },
  ic: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
  right: { alignItems: 'flex-end', flexShrink: 0, maxWidth: '55%' },
  under: { marginTop: 4, alignItems: 'flex-start' },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  kvStacked: { gap: 2 },
  foot: { paddingTop: 6, paddingHorizontal: 8 },
});
