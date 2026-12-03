import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { FAB_MARGIN, SNACK_GAP } from './snackOffset';

/** Content's own side padding (`@/ui` Content) + EmptyState's (Feedback.tsx), both already left of the FAB column. */
const CONTENT_PAD = 16;
const EMPTY_PAD = 12;

/**
 * B-101 (iPhone SE): extra side padding so an empty state's full-width buttons end left of the "+" FAB column
 * (FAB_MARGIN + fab + gap from the screen edge). Symmetric so the block stays centred; on wide screens the buttons'
 * own max width (280) already keeps them clear, so the padding changes nothing there.
 * 16 + 58 + 8 − 16 − 12 = 54 with the design sizes.
 */
export function fabClearInset(fab: number): number {
  return Math.max(0, FAB_MARGIN + fab + SNACK_GAP - CONTENT_PAD - EMPTY_PAD);
}

/** Wrap an `<EmptyState>` (with buttons) on a tab screen that shows `<AddMenu />`. */
export function FabClear({ children }: { children: ReactNode }) {
  const { size } = useTheme();
  return <View style={{ paddingHorizontal: fabClearInset(size.fab) }}>{children}</View>;
}
