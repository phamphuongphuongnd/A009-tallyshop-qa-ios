import { useWindowDimensions } from 'react-native';

import { size } from '@/theme/tokens';

import { IS_IOS } from './platform';

/**
 * Smallest touch AND accessibility frame for anything pressable (48 dp). Reach it with the pressable's own size — a
 * smaller look (44 icon button, 40 header pill, 40 small button) sits inside the 48 frame; never `hitSlop`, which
 * TalkBack / Switch Access ignore (A008 B-75).
 */
export const TOUCH_MIN: number = size.touchMin;

/**
 * Text-size rules, kept pure for tests. Android reports its system steps as floats (1.3f → 1.2999999…), so compare
 * with a tolerance (A008 B-69, A007 B-151). Pick layouts from (width, fontScale), never from how long a text is.
 */
export const atLeastScale = (fontScale: number, min: number) => fontScale >= min - 0.005;

/** From 130 % text wide rows (listing cards, waterfall, key-value) become stacked cards (design-system README). */
export const STACK_FONT_SCALE = 1.3;
export const stackRows = (fontScale: number) => atLeastScale(fontScale, STACK_FONT_SCALE);

/**
 * B-114: from 200 % text on iOS (Larger Text AX2 and up) the tab's search / filter chips / sort caption would fill
 * nearly the whole screen above a list that shows a sliver of one card — they scroll WITH the list instead.
 * Android tops out at 200 % and keeps the fixed header (verified on the A13).
 */
export const headerScrollsWithList = (fontScale: number, os: string) => os === 'ios' && atLeastScale(fontScale, 2);

/**
 * Stat tiles: two per row until the row would leave a tile narrower than ~150 dp at the current text size
 * (2×2 grid on a 360 phone at 100 %, one column at 200 % or on a 320 phone from 130 %).
 */
export function statColumns(contentWidth: number, fontScale: number): 1 | 2 {
  const tile = (contentWidth - 10) / 2;
  return tile >= 150 * Math.max(1, fontScale) * 0.85 ? 2 : 1;
}

/** Segments side by side until each would be narrower than its label needs; then one per row. */
export function segmentsStacked(count: number, contentWidth: number, fontScale: number): boolean {
  return contentWidth / count < 84 * Math.max(1, fontScale);
}

/** Width, font scale and the derived layout switches for the current window. */
export function useLayoutInfo() {
  const { width, fontScale } = useWindowDimensions();
  const content = Math.min(width, size.contentMax) - 32;
  return { width, fontScale, content, stacked: stackRows(fontScale), headerInList: headerScrollsWithList(fontScale, IS_IOS ? 'ios' : 'other') };
}
