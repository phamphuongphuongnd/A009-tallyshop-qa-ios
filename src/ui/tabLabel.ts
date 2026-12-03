/**
 * Tab label size (B-08, B-30). Pure, unit-tested — no React Native imports.
 *
 * Labels follow the phone's text size up to ×1.3 (11 → 14.3 px) and are never cut. The size is chosen from the REAL
 * room a label has and the REAL width of the widest label:
 * - room: react-navigation's tab button keeps `padding: 5` on each side (bottom-tabs BottomTabItem
 *   `tabVerticalUiKit`), our label 2 + 2, plus 3 px for rounding → tab width − 17. On a 320 dp phone that is 47 px,
 *   while "Overview" in Inter SemiBold 11 px is 50.85 px — why B-30 showed "Overvie…" even at 100 %.
 * - width: measured on the device by a hidden Text (TabBar.tsx `TabLabelProbe`, onTextLayout); until then the
 *   conservative estimate below.
 * All five labels use one size; the text is drawn with allowFontScaling off (the size already includes the phone's
 * scale); each tab keeps its full name as accessibilityLabel.
 */
export const TAB_LABEL_BASE = 11;
export const TAB_LABEL_MAX_SCALE = 1.3;
/** Room lost around a label inside one tab: button padding 5 + 5, label padding 2 + 2, rounding 3. */
export const TAB_LABEL_SIDE = 17;
/** Never smaller than this (the icons + accessibility labels still carry the tab). */
export const TAB_LABEL_MIN = 9;
/**
 * Estimate before the device measured: 0.64 em per character. Inter SemiBold measures 0.47–0.63 em per character on
 * these words (font file: "Overview" 50.85 px at 11 px = 0.578 em) — 0.64 × 8 × 11 = 56.3 px, on the safe side.
 */
const CHAR_EM = 0.64;

export interface TabLabelFont {
  fontSize: number;
  lineHeight: number;
}

/** Widest label at 11 px before the device measured it (characters × CHAR_EM). */
export function estimateWidestAtBase(labels: readonly string[]): number {
  return Math.max(1, ...labels.map((l) => l.length)) * CHAR_EM * TAB_LABEL_BASE;
}

/**
 * Font of the tab labels for tabs `tabWidth` wide.
 * `widestAtBase` = width in px of the widest label drawn at 11 px (measured, or `estimateWidestAtBase`).
 */
export function tabLabelFont(tabWidth: number, fontScale: number, widestAtBase: number): TabLabelFont {
  const wanted = TAB_LABEL_BASE * Math.min(Math.max(fontScale, 1), TAB_LABEL_MAX_SCALE);
  const room = Math.max(0, tabWidth - TAB_LABEL_SIDE);
  const fits = (TAB_LABEL_BASE * room) / Math.max(widestAtBase, 1);
  const fontSize = Math.max(TAB_LABEL_MIN, Math.floor(Math.min(wanted, fits) * 10) / 10);
  return { fontSize, lineHeight: Math.round(fontSize * 1.27) };
}

/** Bar height without the bottom inset: 62 with the 14 px label line, taller with a taller label line. */
export function tabBarHeight(lineHeight: number, base: number): number {
  return base + Math.max(0, lineHeight - 14);
}
