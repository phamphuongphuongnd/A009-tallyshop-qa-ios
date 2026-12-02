import { useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';

import { font, useTheme } from '@/theme';
import { Txt } from '@/ui';

const ACTION_W = 96;

/**
 * Swipe left to reveal one action ("Archive", "Delete"). PanResponder + Animated on the native driver, no gesture
 * library per row (fact rn-perf-android-measure: a Swipeable per row was half the list's mount time). The action is
 * also a screen-reader action on the row (TalkBack / VoiceOver "Actions").
 */
export function SwipeRow({
  actionLabel,
  onAction,
  destructive,
  radius,
  children,
}: {
  actionLabel: string;
  onAction: () => void;
  destructive?: boolean;
  /** Corner radius of the row (the action panel follows it). */
  radius?: number;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const [x] = useState(() => new Animated.Value(0));
  const openRef = useRef(false);

  const snap = (to: number) => {
    openRef.current = to !== 0;
    Animated.spring(x, { toValue: to, useNativeDriver: true, bounciness: 0, speed: 20 }).start();
  };

  // The responder's callbacks read openRef only while a gesture runs, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_e, g) => {
        const base = openRef.current ? -ACTION_W : 0;
        x.setValue(Math.min(0, Math.max(-ACTION_W * 1.5, base + g.dx)));
      },
      onPanResponderRelease: (_e, g) => {
        const base = openRef.current ? -ACTION_W : 0;
        snap(base + g.dx < -ACTION_W / 2 ? -ACTION_W : 0);
      },
      onPanResponderTerminate: () => snap(openRef.current ? -ACTION_W : 0),
    }),
  );

  const run = () => {
    snap(0);
    onAction();
  };

  return (
    <View
      style={[styles.wrap, { borderRadius: radius }]}
      accessibilityActions={[{ name: 'swipeAction', label: actionLabel }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'swipeAction') onAction();
      }}
    >
      <View style={[StyleSheet.absoluteFill, styles.under, { backgroundColor: destructive ? colors.loss : colors.surface2, borderRadius: radius }]}>
        <Pressable onPress={run} accessibilityRole="button" accessibilityLabel={actionLabel} style={styles.action}>
          <Txt style={[font(600, 14, 18), { color: destructive ? colors.onPrimary : colors.ink }]} numberOfLines={1}>
            {actionLabel}
          </Txt>
        </Pressable>
      </View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  under: { alignItems: 'flex-end', justifyContent: 'center' },
  action: { width: ACTION_W, height: '100%', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
});
