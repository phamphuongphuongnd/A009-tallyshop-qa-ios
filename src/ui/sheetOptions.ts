/**
 * Native sheet routes (`presentation: 'formSheet'` in app/_layout.tsx) — B-107 / B-108 (iOS AX3, iPhone SE): with
 * `sheetAllowedDetents: 'fitToContents'` a sheet taller than the screen is clamped by the system but its content is
 * not, so Save / Done / Manage shops ended up under the screen edge (same as A008 B-48). Pure, unit-tested.
 *
 * From 130 % text the sheet opens at full height (one fixed detent) so its content gets a known height and the
 * scroll view inside shrinks to it; below that it keeps fitting its content (the mockup's short sheets).
 */
import { atLeastScale } from './layout';

/** From this text scale the sheet routes open full height. */
export const SHEET_FULL_FONT_SCALE = 1.3;

export type SheetRouteOptions =
  | { presentation: 'formSheet'; sheetAllowedDetents: 'fitToContents' }
  | { presentation: 'formSheet'; sheetAllowedDetents: number[]; sheetGrabberVisible: boolean };

export function sheetRouteOptions(fontScale: number): SheetRouteOptions {
  return atLeastScale(fontScale, SHEET_FULL_FONT_SCALE)
    ? { presentation: 'formSheet', sheetAllowedDetents: [1.0], sheetGrabberVisible: true }
    : { presentation: 'formSheet', sheetAllowedDetents: 'fitToContents' };
}
