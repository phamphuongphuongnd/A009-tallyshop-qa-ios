import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SheetSurface, useDiscardGuard, type DiscardGuardOptions } from './Overlays';
import { IS_IOS } from './platform';

/**
 * Body of a native sheet route (`presentation: 'formSheet'`, options from `sheetRouteOptions` in app/_layout.tsx) —
 * B-107 / B-108. Everything a sheet needs to stay usable at the largest text:
 * - root and surface shrink to the sheet's height (`flexShrink`), the content is a ScrollView that shrinks too, so
 *   nothing is drawn under the screen edge when the sheet is full height;
 * - header keeps Cancel + the main action (`primary`, e.g. Save) or one `action` (Done) — reachable above a keyboard;
 * - optional sticky `footer` under the scroll; iOS "Done" bar over the number keypad (SheetSurface);
 * - keyboard pushes the sheet up (KeyboardAvoidingView); `dirty` asks "Discard changes?" on leave.
 * Screens that build their own sheet root need the same: root `flexShrink: 1`, ScrollView `flexGrow: 0, flexShrink: 1`.
 */
export function SheetRoute({
  id,
  title,
  onCancel,
  primary,
  action,
  dirty,
  guard,
  overlay,
  footer,
  children,
}: {
  /** nativeID of the root (screen id, e.g. "S-18"). */
  id?: string;
  title: string;
  onCancel?: () => void;
  primary?: { label: string; onPress: () => void; disabled?: boolean };
  action?: { label: string; onPress: () => void };
  /** Pass to guard leaving with unsaved changes (needs the router). */
  dirty?: boolean;
  /** Extra guard options (B-45 `sticky` for native formSheet routes that are dismissed by swipe). */
  guard?: DiscardGuardOptions;
  /** Rendered next to the guard's dialog, outside the scrolling content (e.g. `useSoftSheetGuard().node`). */
  overlay?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView nativeID={id} testID="sheet-route" behavior={IS_IOS ? 'padding' : 'height'} style={styles.root}>
      <SheetSurface
        title={title}
        onCancel={onCancel}
        primary={primary}
        action={action}
        footer={footer}
        style={[styles.surface, { paddingBottom: Math.max(insets.bottom, 12) }]}
      >
        <ScrollView testID="sheet-route-scroll" keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.body}>
          {children}
        </ScrollView>
      </SheetSurface>
      {dirty !== undefined ? <DiscardGuard dirty={dirty} opts={guard} /> : null}
      {overlay}
    </KeyboardAvoidingView>
  );
}

function DiscardGuard({ dirty, opts }: { dirty: boolean; opts?: DiscardGuardOptions }) {
  return useDiscardGuard(dirty, undefined, opts);
}

const styles = StyleSheet.create({
  root: { flexShrink: 1 },
  surface: { flexShrink: 1, boxShadow: undefined },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: 14, paddingTop: 4 },
});
