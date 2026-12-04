/**
 * Screen frames of the 2A screens (mockup `.nav` + scrolling form + sticky bottom button; route sheets).
 * - `FormScreen`: full-screen editor — header (‹ back or ✕ close, title, text action "Save"), scrolling content that
 *   clears the keyboard, optional sticky footer (S-02 "Create shop"), "Discard changes?" while dirty (useDiscardGuard).
 * - `RouteSheet`: content of a native formSheet route (S-03, S-09, S-19a): title row + Done / Cancel (Done by default,
 *   B-108), no own scrim.
 */
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { IS_IOS } from '@/ui/platform';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { Content, IconBack, IconButton, IconClose, TextButton, Txt, useDiscardGuard, useLayoutInfo } from '@/ui';

export function FormHeader({
  title,
  onClose,
  close = 'back',
  action,
  onAction,
  actionDisabled,
}: {
  title: string;
  onClose?: () => void;
  close?: 'back' | 'close';
  action?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
}) {
  return (
    <View style={styles.nav}>
      {onClose ? (
        <IconButton
          icon={close === 'close' ? IconClose : IconBack}
          accessibilityLabel={close === 'close' ? t('common:actions.close') : t('common:actions.back')}
          onPress={onClose}
        />
      ) : null}
      <Txt variant="title" accessibilityRole="header" style={[styles.title, !onClose && styles.titlePad]} numberOfLines={2}>
        {title}
      </Txt>
      {action ? <TextButton label={action} onPress={onAction} disabled={actionDisabled} /> : null}
    </View>
  );
}

export function FormScreen({
  header,
  children,
  footer,
  dirty = false,
  scrollRef,
  id,
}: {
  /** Screen id (product.md §5), set as the root's nativeID. */
  id?: string;
  header: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Leaving asks "Discard changes?" while true. */
  dirty?: boolean;
  /** From `useFieldScroll` (Save with errors scrolls to the first one). */
  scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const guard = useDiscardGuard(dirty);
  return (
    <SafeAreaView nativeID={id} edges={['top']} style={[styles.root, { backgroundColor: colors.bg }]}>
      {header}
      <KeyboardAvoidingView style={styles.root} behavior={IS_IOS ? 'padding' : undefined}>
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scroll, !footer && { paddingBottom: insets.bottom + 24 }]}>
          <Content gap={16}>{children}</Content>
        </ScrollView>
        {footer ? (
          <View style={[styles.footer, { paddingBottom: insets.bottom + 12, backgroundColor: colors.bg, borderTopColor: colors.border }]}>
            <Content>{footer}</Content>
          </View>
        ) : null}
      </KeyboardAvoidingView>
      {guard}
    </SafeAreaView>
  );
}

export function RouteSheet({
  title,
  action,
  onAction,
  cancel,
  children,
  dirty = false,
  id,
}: {
  id?: string;
  title: string;
  action?: string;
  onAction?: () => void;
  /** Muted "Cancel" instead of a primary action. */
  cancel?: () => void;
  children: ReactNode;
  dirty?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const guard = useDiscardGuard(dirty);
  return (
    <View nativeID={id} style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.sheetHead}>
        <Txt variant="title" accessibilityRole="header" maxFontSizeMultiplier={2} style={styles.title}>
          {title}
        </Txt>
        {/*
          B-108: the header ALWAYS has a way out. S-03 passed neither `action` nor `cancel`, so at AX3 (sheet full height,
          list scrolled) there was no Done / Close in sight. TODO(merge 2A): keep this default if RouteSheet changes.
        */}
        {action ? (
          <TextButton label={action} maxFontSizeMultiplier={2} onPress={onAction} />
        ) : cancel ? (
          <TextButton label={t('common:actions.cancel')} tone="muted" maxFontSizeMultiplier={2} onPress={cancel} />
        ) : (
          <TextButton label={t('common:actions.done')} maxFontSizeMultiplier={2} onPress={() => router.back()} />
        )}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody} style={styles.noGrow}>
        {children}
      </ScrollView>
      {guard}
    </View>
  );
}

/** Plain full-screen root (list screens): safe area, app background, screen id as nativeID. */
export function ScreenRoot({ id, children }: { id: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView nativeID={id} edges={['top', 'bottom']} style={[styles.root, { backgroundColor: colors.bg }]}>
      {children}
    </SafeAreaView>
  );
}

/**
 * §5.0 "Save lỗi → cuộn tới ô lỗi đầu": wrap each field in `<View onLayout={at('name')}>` (direct children of the
 * form content), then `scrollToFirst(errors, order)`.
 */
export function useFieldScroll() {
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const ys = useRef(new Map<string, number>());
  return {
    scrollRef,
    at: (name: string) => (e: LayoutChangeEvent) => {
      ys.current.set(name, e.nativeEvent.layout.y);
    },
    scrollToFirst: (errors: object, order: readonly string[]) => {
      const first = order.find((k) => k in errors);
      const y = first ? ys.current.get(first) : undefined;
      if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
    },
  };
}

/**
 * Leave a dirty form after a successful Save without "Discard changes?": `leave(() => router.back())` turns the guard
 * off first (`saved` → pass `dirty && !saved`), then navigates on the next commit (A008 B-47 family).
 */
export function useLeaveAfterSave(): { saved: boolean; leave: (go: () => void) => void } {
  const [go, setGo] = useState<null | (() => void)>(null);
  useEffect(() => {
    if (go) go();
  }, [go]);
  return { saved: go !== null, leave: (fn) => setGo(() => fn) };
}

/** Two fields side by side ("Track payouts from" + "Etsy balance"); one per row at large text or on narrow phones. */
export function Pair({ children }: { children: [ReactNode, ReactNode] }) {
  const { stacked, content } = useLayoutInfo();
  const column = stacked || content < 300;
  return (
    <View style={column ? styles.pairCol : styles.pairRow}>
      <View style={column ? undefined : styles.pairItem}>{children[0]}</View>
      <View style={column ? undefined : styles.pairItem}>{children[1]}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  pairRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  pairCol: { gap: 16 },
  pairItem: { flex: 1, minWidth: 0 },
  root: { flex: 1 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2, paddingRight: 8, paddingBottom: 8, paddingLeft: 4, minHeight: 52 },
  title: { flex: 1, letterSpacing: -0.2 },
  titlePad: { marginLeft: 12 },
  scroll: { paddingTop: 4, paddingBottom: 24 },
  footer: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  sheet: { paddingTop: 20, paddingHorizontal: 20, gap: 12, flexShrink: 1 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: -8, minHeight: 48 },
  sheetBody: { gap: 12, paddingBottom: 4 },
  noGrow: { flexGrow: 0, flexShrink: 1 },
});
