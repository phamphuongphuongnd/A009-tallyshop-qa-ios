import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { t } from '@/i18n';
import { font, useTheme } from '@/theme';

import { Button, IconButton, TextButton } from './Button';
import { Card } from './Card';
import { IconCheck, IconClose, IconWarning, type IconComponent } from './icons';
import { Txt } from './Txt';

/** Text scale cap of the compact reminder card (B-109). */
export const COMPACT_MAX_SCALE = 1.3;

/**
 * EmptyState.md: 132 `primary-soft` disc with a line icon, headline, one sentence, primary action (+ optional
 * secondary button / link). Never a dead end.
 */
export function EmptyState({
  icon: Icon,
  title,
  body,
  primary,
  secondary,
  link,
}: {
  icon: IconComponent;
  title: string;
  body?: string;
  primary?: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
  link?: { label: string; onPress: () => void };
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.illus, { backgroundColor: colors.primarySoft }]} importantForAccessibility="no-hide-descendants">
        <Icon color={colors.primary} size={56} strokeWidth={1.6} />
      </View>
      <Txt accessibilityRole="header" align="center" style={[font(600, 19, 25), styles.emptyTitle]}>
        {title}
      </Txt>
      {body ? (
        <Txt align="center" style={[font(400, 14.5, 21), styles.emptyBody, { color: colors.inkMuted }]}>
          {body}
        </Txt>
      ) : null}
      {primary ? <Button label={primary.label} onPress={primary.onPress} style={styles.emptyBtn} /> : null}
      {secondary ? <Button label={secondary.label} variant="secondary" onPress={secondary.onPress} style={styles.emptyBtn} /> : null}
      {link ? <TextButton label={link.label} size="sm" onPress={link.onPress} /> : null}
    </View>
  );
}

/**
 * Reminder card (Overview top): `warn-soft`, icon, one line, one small action, ✕ hides it (the screen keeps the
 * 7-day snooze).
 */
export function ReminderCard({
  icon: Icon = IconWarning,
  text,
  action,
  onAction,
  onDismiss,
  compact,
}: {
  icon?: IconComponent;
  text: string;
  action?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  /**
   * Large-text layout (B-109, iOS AX3: the card filled the screen): the text stops growing at ×1.3 and the action is a
   * text link under it instead of a button. The text wraps in full — a "…" cut away the date range on Android at
   * 200 % (A009 B-39); the ✕ stays beside the text. Overview and Ads pass `compact` from 130 % text.
   */
  compact?: boolean;
}) {
  const { colors } = useTheme();
  if (compact) {
    return (
      <Card variant="warn" style={styles.compact}>
        <View style={styles.remindCompact} accessible={!action} accessibilityLabel={action ? undefined : text}>
          <Icon color={colors.warnInk} size={18} strokeWidth={2} />
          <View style={styles.compactBody}>
            <Txt variant="label" maxFontSizeMultiplier={COMPACT_MAX_SCALE} accessibilityLabel={text}>
              {text}
            </Txt>
            {action ? (
              <View style={styles.compactAction}>
                <TextButton label={action} size="sm" maxFontSizeMultiplier={COMPACT_MAX_SCALE} onPress={onAction} />
              </View>
            ) : null}
          </View>
          {onDismiss ? <IconButton icon={IconClose} color={colors.inkMuted} accessibilityLabel={t('ui:feedback.dismiss')} onPress={onDismiss} /> : null}
        </View>
      </Card>
    );
  }
  return (
    <Card variant="warn">
      <View style={styles.remind}>
        <View style={styles.remindIc}>
          <Icon color={colors.warnInk} size={20} strokeWidth={2} />
        </View>
        <View style={styles.grow}>
          <Txt variant="label">{text}</Txt>
          {action ? <Button label={action} size="sm" onPress={onAction} style={styles.remindBtn} /> : null}
        </View>
        {onDismiss ? (
          <View style={styles.remindX}>
            <IconButton icon={IconClose} color={colors.inkMuted} accessibilityLabel={t('ui:feedback.dismiss')} onPress={onDismiss} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

/** Success card: `profit-soft` with a check ("No listing lost money in Nov 2026."). */
export function SuccessCard({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <Card variant="ok">
      <View style={styles.okRow}>
        <IconCheck color={colors.profit} size={20} strokeWidth={2.4} />
        <Txt variant="label" style={styles.flex1}>
          {text}
        </Txt>
      </View>
    </Card>
  );
}

/** Read error: `loss-soft` card "Something went wrong reading your data." + Try again. */
export function ErrorCard({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <Card variant="bad">
      <View style={styles.errBody} accessibilityLiveRegion="polite">
        <Txt variant="label">{message ?? t('common:readError')}</Txt>
        {onRetry ? <Button label={t('common:actions.tryAgain')} size="sm" onPress={onRetry} /> : null}
      </View>
    </Card>
  );
}

/** One skeleton block (`.sk`, `surface-2`, radius 8) with a soft pulse. Hidden from screen readers. */
export function Skeleton({ width = '100%', height = 12, radius = 8, style }: { width?: DimensionValue; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.55, duration: 600, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <Animated.View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.surface2, opacity: pulse }, style]}
    />
  );
}

/** Loading card of the mockup: label, big number, two lines (shown ≤ 300 ms). Announced as "Loading". */
export function SkeletonCard() {
  return (
    <Card>
      <View accessible accessibilityLabel={t('ui:feedback.loading')} accessibilityState={{ busy: true }}>
        <Skeleton width={110} height={12} />
        <Skeleton width={170} height={30} style={styles.skBig} />
        <Skeleton height={10} style={styles.skLine} />
        <Skeleton width="70%" height={10} style={styles.skLine} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: 10, paddingTop: 36, paddingHorizontal: 12, paddingBottom: 8 },
  illus: { width: 132, height: 132, borderRadius: 66, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { marginTop: 6 },
  emptyBody: { maxWidth: 280, marginBottom: 8 },
  emptyBtn: { alignSelf: 'stretch', maxWidth: 280, width: '100%', marginHorizontal: 'auto' },
  remind: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  remindIc: { paddingTop: 1 },
  compact: { paddingVertical: 4 },
  remindCompact: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  compactBody: { flex: 1, minWidth: 0 },
  compactAction: { alignSelf: 'flex-start' },
  remindX: { marginTop: -12, marginRight: -12 },
  remindBtn: { marginTop: 8 },
  grow: { flex: 1, minWidth: 0 },
  flex1: { flex: 1 },
  okRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  errBody: { gap: 10, alignItems: 'flex-start' },
  skBig: { marginTop: 10, marginBottom: 4 },
  skLine: { marginTop: 8 },
});
