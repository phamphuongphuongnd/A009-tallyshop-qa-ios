import { useFocusEffect, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { FIXED, font, useTheme } from '@/theme';

import { Button, TextButton } from './Button';
import { DIALOG_BUTTON_MAX_SCALE, DIALOG_MARGIN, DIALOG_TITLE_MAX_SCALE, dialogButtonsStacked, dialogMaxHeight } from './dialogLayout';
import { sheetRoom, useKeyboardOverlap } from './keyboard';
import { KeyboardDoneBar, useKeyboardShown, useNumericKeypad } from './keyboardBar';
import { TOUCH_MIN, useLayoutInfo } from './layout';
import { Txt } from './Txt';
import { IS_ANDROID, IS_IOS } from './platform';

// ---------------------------------------------------------------- Dialog

export interface DialogCardProps {
  title: string;
  body?: string;
  /** Safe action, LEFT (secondary). Default "Cancel". */
  cancelLabel?: string;
  /** Action, RIGHT: red when `destructive` (default), else primary. */
  confirmLabel: string;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  /** Confirm running (spinner, both buttons off). */
  busy?: boolean;
  /** Extra content between text and buttons (the "type DELETE" field). */
  children?: ReactNode;
  confirmDisabled?: boolean;
}

/**
 * Dialog card (`.dialog`): title, one sentence, safe button left, destructive right. Drawn statically in the gallery.
 * B-106: never taller than the window (safe areas + 16 margins); title / body / children scroll; the buttons sit under
 * the scroll and are always on screen, stacked from 130 % text; title and button labels stop growing at ×2.
 */
export function DialogCard({
  title,
  body,
  cancelLabel,
  confirmLabel,
  destructive = true,
  onCancel,
  onConfirm,
  busy,
  children,
  confirmDisabled,
}: DialogCardProps) {
  const { colors, shadows } = useTheme();
  const { height, width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const stacked = dialogButtonsStacked(fontScale, width);
  return (
    <View
      accessibilityViewIsModal
      testID="dialog-card"
      style={[styles.dialog, { maxHeight: dialogMaxHeight(height, insets), backgroundColor: colors.surface, boxShadow: shadows.float }]}
    >
      <ScrollView testID="dialog-scroll" style={styles.dialogScroll} contentContainerStyle={styles.dialogBody} bounces={false} keyboardShouldPersistTaps="handled">
        <Txt accessibilityRole="header" maxFontSizeMultiplier={DIALOG_TITLE_MAX_SCALE} style={font(600, 19, 25)}>
          {title}
        </Txt>
        {body ? <Txt style={[font(400, 15, 21), { color: colors.inkMuted }]}>{body}</Txt> : null}
        {children}
      </ScrollView>
      <View testID="dialog-buttons" style={stacked ? styles.btnStack : styles.btnrow}>
        <Button
          variant="secondary"
          label={cancelLabel ?? t('common:actions.cancel')}
          onPress={onCancel}
          disabled={busy}
          maxFontSizeMultiplier={DIALOG_BUTTON_MAX_SCALE}
          style={stacked ? undefined : styles.btnFlex}
        />
        <Button
          variant={destructive ? 'destructive' : 'primary'}
          label={confirmLabel}
          onPress={onConfirm}
          loading={busy}
          disabled={confirmDisabled}
          maxFontSizeMultiplier={DIALOG_BUTTON_MAX_SCALE}
          style={stacked ? undefined : styles.btnFlex}
        />
      </View>
    </View>
  );
}

function DialogLayer({ onCancel, children, scrim = true }: { onCancel?: () => void; children: ReactNode; scrim?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      behavior={IS_IOS ? 'padding' : 'height'}
      style={[styles.center, { paddingTop: insets.top + DIALOG_MARGIN, paddingBottom: insets.bottom + DIALOG_MARGIN }]}
    >
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: scrim ? FIXED.scrim : 'transparent' }]}
        onPress={onCancel}
        accessible={false}
        importantForAccessibility="no"
      />
      {children}
    </KeyboardAvoidingView>
  );
}

/**
 * Confirm dialog in its own window: scrim tap / back = cancel.
 * `<ConfirmDialog visible={open} title="Delete order?" body="…" confirmLabel="Delete" onCancel={…} onConfirm={…} />`
 */
export function ConfirmDialog({ visible, ...card }: DialogCardProps & { visible: boolean }) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={card.busy ? undefined : card.onCancel}
    >
      <DialogLayer onCancel={card.busy ? undefined : card.onCancel}>
        <DialogCard {...card} />
      </DialogLayer>
    </Modal>
  );
}

/** "Discard changes?" with Keep editing (left) / Discard (red, right). */
export function DiscardDialog({ visible, body, onKeep, onDiscard }: { visible: boolean; body?: string; onKeep: () => void; onDiscard: () => void }) {
  return (
    <ConfirmDialog
      visible={visible}
      title={t('common:discardChanges')}
      body={body}
      cancelLabel={t('common:actions.keepEditing')}
      confirmLabel={t('common:actions.discard')}
      onCancel={onKeep}
      onConfirm={onDiscard}
    />
  );
}

export interface DiscardGuardOptions {
  /** Keep the prevention on from the first edit until `released` (see the B-45 note in the hook). */
  sticky?: boolean;
  /** The screen is leaving on purpose (saved / deleted): prevention off. Only with `sticky`. */
  released?: boolean;
}

/**
 * For a form screen (full screen or a native formSheet route): while `dirty`, leaving (back, swipe, router.back)
 * asks "Discard changes?". Render the returned element.
 * A008 B-47: Discard must turn the prevention OFF before the blocked action runs again, else the dialog returns
 * forever — `repeat()` from usePreventRemove does that; `leaving` keeps it off until the screen is gone.
 */
export function useDiscardGuard(dirty: boolean, body?: string, opts: DiscardGuardOptions = {}): ReactNode {
  const [pending, setPending] = useState<null | (() => void)>(null);
  const [leaving, setLeaving] = useState(false);
  // A009 B-45 (opt-in `sticky`, native formSheet routes): the prevention must not follow `dirty` keystroke by keystroke —
  // a native dismissal (swipe / scrim tap) that began while it was off then met it switched on, and React Navigation
  // logs "removed natively but didn't get removed from JS state". The first edit arms it; it stays on until we leave
  // (`released`: saved / deleted), and a blocked leave of a form that is clean again (value typed back) goes through.
  const [armed, setArmed] = useState(dirty);
  if (dirty && !armed) setArmed(true);
  const dirtyNow = useRef(dirty);
  useEffect(() => {
    dirtyNow.current = dirty;
  }, [dirty]);
  const sticky = !!opts.sticky;
  const prevent = sticky ? armed && !opts.released : dirty;
  usePreventRemove(prevent && !leaving, ({ repeat }) => {
    if (sticky && !dirtyNow.current) repeat();
    else setPending(() => repeat);
  });
  return (
    <DiscardDialog
      visible={!!pending}
      body={body}
      onKeep={() => setPending(null)}
      onDiscard={() => {
        const repeat = pending;
        setPending(null);
        setLeaving(true);
        repeat?.();
      }}
    />
  );
}

// ---------------------------------------------------------------- Bottom sheet

/**
 * Sheet surface (`.sheet`): `radius-sheet` top corners, grab handle, header, content. Drawn statically in the gallery.
 * Header: title + muted Cancel, or title + an `action` ("Done"), or Cancel + title + `primary` ("Save") when both are
 * given (B-107: the main action stays in the header, visible above a keyboard). From 130 % text the buttons get their
 * own row above the title. On iOS a "Done" bar for the number keypad is added while the keyboard is up (`keyboardDone`).
 */
export function SheetSurface({
  title,
  onCancel,
  action,
  primary,
  children,
  footer,
  grab,
  keyboardDone = true,
  style,
}: {
  title?: string;
  onCancel?: () => void;
  /** Right text action instead of Cancel ("Done"). */
  action?: { label: string; onPress: () => void };
  /** Main action next to Cancel ("Save"); `disabled` greys it. */
  primary?: { label: string; onPress: () => void; disabled?: boolean };
  children: ReactNode;
  footer?: ReactNode;
  grab?: ReactNode;
  keyboardDone?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, radius, shadows } = useTheme();
  const { stacked } = useLayoutInfo();
  const keyboardUp = useKeyboardShown();
  const numericKeypad = useNumericKeypad();
  const cap = DIALOG_BUTTON_MAX_SCALE;
  const right = primary ? (
    <TextButton label={primary.label} onPress={primary.onPress} disabled={primary.disabled} maxFontSizeMultiplier={cap} />
  ) : action ? (
    <TextButton label={action.label} onPress={action.onPress} maxFontSizeMultiplier={cap} />
  ) : null;
  const cancel = onCancel ? <TextButton label={t('common:actions.cancel')} tone="muted" onPress={onCancel} maxFontSizeMultiplier={cap} /> : null;
  // B-115: in the stacked (large text) header the title sits in a column of auto height — `flex: 1` there has a zero basis
  // and the title collapsed to nothing (iOS AX3 "Which shop?" sheet: Cancel, no title). Only the one-row header shares width.
  const titleNode = (grow: boolean) =>
    title ? (
      <Txt accessibilityRole="header" variant="title" maxFontSizeMultiplier={DIALOG_TITLE_MAX_SCALE} style={grow ? styles.flex1 : undefined}>
        {title}
      </Txt>
    ) : null;
  // Cancel + primary: Cancel on the left. Otherwise the mockup's title + one action on the right.
  const both = !!primary && !!cancel;
  return (
    <View
      style={[
        styles.sheet,
        { backgroundColor: colors.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, boxShadow: shadows.float },
        style,
      ]}
    >
      {grab ?? <View style={[styles.grab, { backgroundColor: colors.borderStrong }]} />}
      {title || cancel || right ? (
        stacked && (both || (right ?? cancel)) ? (
          <View testID="sheet-header" style={styles.shStacked}>
            <View style={styles.shButtons}>
              {both ? cancel : <View />}
              {both ? right : (right ?? cancel)}
            </View>
            {titleNode(false)}
          </View>
        ) : (
          <View testID="sheet-header" style={[styles.sh, both && styles.shBoth]}>
            {both ? cancel : null}
            {titleNode(true) ?? <View style={styles.flex1} />}
            {both ? right : (right ?? cancel)}
          </View>
        )
      ) : null}
      {children}
      {footer}
      {keyboardDone && keyboardUp && numericKeypad ? <KeyboardDoneBar /> : null}
    </View>
  );
}

/**
 * Bottom sheet over the current screen: drag the handle down, tap the scrim, Cancel or system back closes it; with
 * `dirty` any of those first asks "Discard changes?". Content scrolls; the keyboard pushes it up (measured, A008
 * B-72d, ./keyboard.ts). Max width 640 on tablets. Its <Modal> window gets the app's nav-bar style from
 * modules/system-bars.
 */
export function Sheet({
  visible,
  onClose,
  title,
  action,
  children,
  footer,
  dirty,
  keyboardDone,
}: {
  visible: boolean;
  /** Close for real (after the discard check). */
  onClose: () => void;
  title?: string;
  action?: { label: string; onPress: () => void };
  children: ReactNode;
  /** Sticky buttons under the scrolling content. */
  footer?: ReactNode;
  dirty?: boolean;
  /** iOS "Done" bar over the keyboard (default on, for number pads). Off for text fields: they have a Return key and the bar eats room (B-113). */
  keyboardDone?: boolean;
}) {
  // 5C (B-20 / B-21): a closed Sheet draws nothing, so its hooks (pan gesture, keyboard measuring, Animated value, theme)
  // wait for the first time it opens — each screen mounts several (Add menu, sort, pickers) and the gesture config alone
  // cost ~75 ms of the cold start's first frame on the A13. After the first open it stays mounted (close animation).
  const [opened, setOpened] = useState(visible);
  if (visible && !opened) setOpened(true);
  if (!opened) return null;
  return (
    <SheetBody visible={visible} onClose={onClose} title={title} action={action} footer={footer} dirty={dirty} keyboardDone={keyboardDone}>
      {children}
    </SheetBody>
  );
}

function SheetBody({
  visible,
  onClose,
  title,
  action,
  children,
  footer,
  dirty,
  keyboardDone,
}: {
  visible: boolean;
  /** Close for real (after the discard check). */
  onClose: () => void;
  title?: string;
  action?: { label: string; onPress: () => void };
  children: ReactNode;
  /** Sticky buttons under the scrolling content. */
  footer?: ReactNode;
  dirty?: boolean;
  /** iOS "Done" bar over the keyboard (default on, for number pads). Off for text fields: they have a Return key and the bar eats room (B-113). */
  keyboardDone?: boolean;
}) {
  const { colors, size } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [drag] = useState(() => new Animated.Value(height));
  const [asking, setAsking] = useState(false);
  const root = useRef<ComponentRef<typeof View>>(null);
  const keyboard = useKeyboardOverlap(root);
  const room = sheetRoom(height, keyboard.overlap, insets);

  useEffect(() => {
    if (visible) {
      drag.setValue(height);
      Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
    }
  }, [visible, drag, height]);

  const requestClose = () => {
    if (dirty) {
      Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
      setAsking(true);
    } else {
      Animated.timing(drag, { toValue: height, duration: 180, useNativeDriver: true }).start(() => onClose());
    }
  };

  const pan = usePanGesture({
    runOnJS: true,
    onUpdate: (e) => drag.setValue(Math.max(0, e.translationY)),
    onDeactivate: (e) => {
      if (e.translationY > 120 || e.velocityY > 900) requestClose();
      else Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
    },
  });

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={requestClose}>
      <GestureHandlerRootView style={styles.flex1}>
        <View ref={root} onLayout={keyboard.onLayout} style={[styles.bottom, { paddingBottom: room.keyboardSpace }]}>
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: FIXED.scrim, opacity: drag.interpolate({ inputRange: [0, height], outputRange: [1, 0], extrapolate: 'clamp' }) },
            ]}
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={requestClose} accessible={false} importantForAccessibility="no" />
          </Animated.View>
          <Animated.View style={[styles.sheetWrap, { maxWidth: size.contentMax, maxHeight: room.maxHeight, transform: [{ translateY: drag }] }]}>
            <SheetSurface
              title={title}
              onCancel={requestClose}
              action={action}
              keyboardDone={keyboardDone}
              style={{ paddingBottom: room.paddingBottom }}
              grab={
                <GestureDetector gesture={pan}>
                  <View
                    style={styles.grabArea}
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={t('common:actions.close')}
                    accessibilityHint={t('ui:sheet.dragHint')}
                    onAccessibilityTap={requestClose}
                  >
                    <View style={[styles.grab, { backgroundColor: colors.borderStrong }]} />
                  </View>
                </GestureDetector>
              }
              footer={room.compact ? undefined : footer}
            >
              <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody} style={styles.noGrow}>
                {children}
                {room.compact ? footer : null}
              </ScrollView>
            </SheetSurface>
          </Animated.View>
          {asking ? (
            <View style={StyleSheet.absoluteFill}>
              <DialogLayer scrim={false} onCancel={() => setAsking(false)}>
                <DialogCard
                  title={t('common:discardChanges')}
                  cancelLabel={t('common:actions.keepEditing')}
                  confirmLabel={t('common:actions.discard')}
                  onCancel={() => setAsking(false)}
                  onConfirm={() => {
                    setAsking(false);
                    onClose();
                  }}
                />
              </DialogLayer>
            </View>
          ) : null}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// ---------------------------------------------------------------- Snackbar

export interface SnackbarOptions {
  message: string;
  /** "Undo" (shown upper-case). */
  actionLabel?: string;
  onAction?: () => void;
  /** ms; default 5000 (longer with a screen reader — SheetAndDialog.md). */
  duration?: number;
}

type SnackState = (SnackbarOptions & { id: number }) | null;
let snack: SnackState = null;
let snackId = 0;
let offset: number | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Show a snackbar (replaces the one showing): `showSnackbar({ message: 'Deleted order #3416', actionLabel: 'Undo', onAction })`. */
export function showSnackbar(options: SnackbarOptions): void {
  snack = { ...options, id: ++snackId };
  emit();
}

export function hideSnackbar(): void {
  snack = null;
  emit();
}

/**
 * While this screen is focused, keep the snackbar `px` above the bottom safe area — clear of the tab bar and the FAB
 * so a late Undo tap never lands on them (A006 B-27).
 */
export function useSnackbarOffset(px: number) {
  useFocusEffect(
    useCallback(() => {
      offset = px;
      emit();
      return () => {
        offset = null;
        emit();
      };
    }, [px]),
  );
}

/** Snackbar look (`.snack`): dark in both themes, bold moss "UNDO". Also drawn statically in the gallery. */
export function SnackbarView({ message, actionLabel, onAction }: { message: string; actionLabel?: string; onAction?: () => void }) {
  const { radius, shadows } = useTheme();
  return (
    <View accessibilityLiveRegion="polite" style={[styles.snack, { backgroundColor: FIXED.snackBg, borderRadius: radius.btn, boxShadow: shadows.float }]}>
      <Txt style={[font(500, 14, 18), { color: FIXED.snackInk, flex: 1 }]}>{message}</Txt>
      {actionLabel ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={actionLabel} style={styles.snackAct}>
          <Txt style={[font(700, 14, 18), { color: FIXED.snackAction }]}>{actionLabel.toUpperCase()}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Mounted once at the app root (app/_layout.tsx). */
export function SnackbarHost() {
  const s = useSyncExternalStore(subscribe, () => snack);
  const extra = useSyncExternalStore(subscribe, () => offset);
  const { size } = useTheme();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!s) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    AccessibilityInfo.announceForAccessibility(s.actionLabel ? `${s.message}. ${s.actionLabel}` : s.message);
    (async () => {
      const base = s.duration ?? 5000;
      let ms = base;
      try {
        if (await AccessibilityInfo.isScreenReaderEnabled()) ms = Math.max(base * 2, 10000);
        if (IS_ANDROID) ms = Math.max(ms, await AccessibilityInfo.getRecommendedTimeoutMillis(base));
      } catch {
        // keep base
      }
      if (!cancelled) timer = setTimeout(() => snack?.id === s.id && hideSnackbar(), ms);
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [s]);

  if (!s) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.snackHost]}>
      <View style={{ width: '100%', maxWidth: size.contentMax - 24, marginBottom: insets.bottom + (extra ?? 16) }}>
        <SnackbarView
          message={s.message}
          actionLabel={s.actionLabel}
          onAction={() => {
            hideSnackbar();
            s.onAction?.();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  // Shrinks so the sticky footer (Save) stays on screen when the content is long (B-106).
  noGrow: { flexGrow: 0, flexShrink: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  dialog: { width: '100%', maxWidth: 420, flexShrink: 1, minHeight: 0, borderRadius: 24, paddingTop: 22, paddingHorizontal: 20, paddingBottom: 16, gap: 10 },
  dialogScroll: { flexGrow: 0, flexShrink: 1 },
  dialogBody: { gap: 10 },
  btnrow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  btnStack: { gap: 10, marginTop: 8 },
  btnFlex: { flexGrow: 1, flexBasis: 0 },
  bottom: { flex: 1, justifyContent: 'flex-end' },
  sheetWrap: { width: '100%', alignSelf: 'center' },
  sheet: { paddingTop: 8, paddingHorizontal: 20, paddingBottom: 34, gap: 12, flexShrink: 1 },
  sheetBody: { gap: 12 },
  grabArea: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 6, marginTop: -8, marginBottom: -4 },
  grab: { width: 40, height: 5, borderRadius: 3, opacity: 0.6, alignSelf: 'center' },
  sh: { flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: -8 },
  shBoth: { marginLeft: -8 },
  shStacked: { gap: 4 },
  shButtons: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: -8 },
  snackHost: { justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 12 },
  snack: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4, paddingLeft: 16, paddingRight: 4, minHeight: 52 },
  snackAct: { minHeight: TOUCH_MIN, minWidth: TOUCH_MIN, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
});
