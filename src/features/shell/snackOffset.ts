import { useTheme } from '@/theme';
import { useSnackbarOffset } from '@/ui/Overlays';

/** FAB distance from the tab bar / screen edge (AddMenu positions it there). */
export const FAB_MARGIN = 16;
/** Air between the FAB top and the snackbar. */
export const SNACK_GAP = 8;

/**
 * Snackbar offset above the bottom safe area on a tab screen with the "+" FAB (B-05): the root SnackbarHost only adds
 * the safe area, so clear the tab bar, the FAB margin and the FAB itself — a late Undo tap never lands on "+".
 * With the design sizes: 62 + 16 + 58 + 8 = 144.
 */
export function snackOffsetAboveFab(tabbarH: number, fab: number): number {
  return tabbarH + FAB_MARGIN + fab + SNACK_GAP;
}

/** Call once in a tab screen that shows `<AddMenu />`: sizes from the theme, active while the screen is focused. */
export function useSnackbarAboveFab(): void {
  const { size } = useTheme();
  useSnackbarOffset(snackOffsetAboveFab(size.tabbarH, size.fab));
}
