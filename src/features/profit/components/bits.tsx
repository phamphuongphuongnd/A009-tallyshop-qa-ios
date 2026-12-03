/**
 * Small pieces shared by the 2C screens: period pill (detail headers), filter chip, error boundary ("Something went
 * wrong reading your data." [Try again]), screen frame.
 */
import { Component, useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { notifyInteraction } from '@/state/idleQueue';
import { font, useTheme } from '@/theme';
import { Content, ErrorCard, IconChevronDown, TOUCH_MIN, TextButton, Txt } from '@/ui';

/**
 * Screen background + top inset (tabs draw their own bar below). `id` = screen code ("S-04"), the root's testID.
 * Touches pause the idle queue (`notifyInteraction`, perf round 3b).
 */
export function ScreenFrame({ id, children, bottom }: { id: string; children: ReactNode; bottom?: boolean }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView
      testID={id}
      edges={bottom ? ['top', 'bottom'] : ['top']}
      style={[styles.flex, { backgroundColor: colors.bg }]}
      // Work done ahead (idle queue) waits while the user touches / scrolls, and 1 s after.
      onTouchStart={notifyInteraction}
      onTouchEnd={notifyInteraction}
    >
      {children}
    </SafeAreaView>
  );
}

/** "Nov 2026 ▾" button of detail screens (S-07) → S-05. */
export function PeriodPill({ label }: { label: string }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable
      onPress={() => router.push(routes.period())}
      accessibilityRole="button"
      accessibilityLabel={t('ui:header.periodA11y', { period: label })}
      accessibilityHint={t('ui:header.periodHint')}
      style={styles.frame}
    >
      {({ pressed }) => (
        <View style={[styles.pill, { backgroundColor: pressed ? colors.border : colors.surface2, borderRadius: radius.pill }]}>
          <Txt numberOfLines={1} style={font(600, 14, 18)}>
            {label}
          </Txt>
          <IconChevronDown color={colors.ink} size={18} strokeWidth={2} />
        </View>
      )}
    </Pressable>
  );
}

/** S-06 filter chip: pill, selected = primary fill. 48 touch frame around the 36 look. */
export function FilterChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }} style={styles.frame}>
      {({ pressed }) => (
        <View
          style={[
            styles.chip,
            {
              borderRadius: radius.pill,
              backgroundColor: selected ? colors.primary : pressed ? colors.surface2 : colors.surface,
              borderColor: selected ? colors.primary : colors.borderStrong,
            },
          ]}
        >
          <Txt numberOfLines={1} style={[font(selected ? 600 : 500, 14, 18), { color: selected ? colors.onPrimary : colors.ink }]}>
            {label}
          </Txt>
        </View>
      )}
    </Pressable>
  );
}

/** Guide articles other screens link to (S-25 "các màn khác link thẳng tới bài liên quan"). */
export type GuideSlug = 'how-profit' | 'roas-break-even' | 'etsy-csv' | 'ads-spend' | 'offsite-ads' | 'held-money' | 'refunds-credits' | 'counting-time';

/** Text link to one Guide article, titled like the article ("ROAS and break-even ROAS"). */
export function GuideLink({ slug }: { slug: GuideSlug }) {
  return (
    <View style={styles.guide}>
      <TextButton
        label={t(`guide:articles.${slug}.title`)}
        size="sm"
        accessibilityLabel={`${t(`guide:articles.${slug}.title`)}, ${t('guide:link.hint')}`}
        onPress={() => router.push(routes.guideArticle(slug))}
      />
    </View>
  );
}

/**
 * Horizontal row of filter chips that keeps the selected chip in view (B-06: "Needs unit cost" opened from S-14d sat
 * off the right edge). Scrolls when the selection changes and when the selected chip is first laid out.
 */
export function ChipRow<K extends string>({ items, selected, onSelect }: { items: readonly { key: K; label: string }[]; selected: K; onSelect: (k: K) => void }) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const xs = useRef(new Map<string, number>());
  const reveal = (k: string) => {
    const x = xs.current.get(k);
    if (x !== undefined) scroll.current?.scrollTo({ x: Math.max(0, x - 16), animated: true });
  };
  useEffect(() => {
    reveal(selected);
  }, [selected]);
  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {items.map((it) => (
        <View
          key={it.key}
          onLayout={(e) => {
            xs.current.set(it.key, e.nativeEvent.layout.x);
            if (it.key === selected) reveal(it.key);
          }}
        >
          <FilterChip label={it.label} selected={it.key === selected} onPress={() => onSelect(it.key)} />
        </View>
      ))}
    </ScrollView>
  );
}

interface BoundaryState {
  error: boolean;
  attempt: number;
}

/** A render error while reading data → ErrorCard; "Try again" renders the children again. */
export class DataBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { error: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { error: true };
  }

  componentDidCatch(err: unknown) {
    console.warn('[2C] screen data error', err);
  }

  render() {
    if (this.state.error) {
      return (
        <Content style={styles.err}>
          <ErrorCard onRetry={() => this.setState((s) => ({ error: false, attempt: s.attempt + 1 }))} />
        </Content>
      );
    }
    return <View key={this.state.attempt} style={styles.flex}>{this.props.children}</View>;
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  frame: { minHeight: TOUCH_MIN, justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40, paddingLeft: 12, paddingRight: 8 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderWidth: 1, justifyContent: 'center' },
  err: { paddingTop: 12 },
  chips: { gap: 8, paddingHorizontal: 16 },
  guide: { alignItems: 'flex-start' },
});
