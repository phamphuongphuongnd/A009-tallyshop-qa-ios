/**
 * Tab label size (B-08, B-30). Pure, unit-tested — no React Native imports.
 *
 * Labels follow the phone's text size up to ×1.3 (11 → 14.3 px) and are never cut: the size is chosen up front so the
 * longest label fits one tab ("Overview" on a 320 dp phone at 200 % text was cut to "Overvie" by Android's
 * adjustsFontSizeToFit). All five use the same size. The text is drawn with allowFontScaling off (the size already
 * includes the phone's scale); each tab keeps its full name as accessibilityLabel.
 */
export const TAB_LABEL_BASE = 11;
export const TAB_LABEL_MAX_SCALE = 1.3;
/** Inter SemiBold width per character, as a share of the font size — ~0.59 for these words, 0.64 leaves room. */
const CHAR_EM = 0.64;
/** Horizontal room a tab keeps around its label (2 px padding each side + 2 px for rounding). */
const LABEL_SIDE = 6;
/** Floor: below this the label would be unreadable; the icons + accessibility labels still carry the tab. */
export const TAB_LABEL_MIN = 9;

export interface TabLabelFont {
  fontSize: number;
  lineHeight: number;
}

/** Font of the tab labels for a bar `barWidth` wide (window width minus the bar's 4 + 4 padding). */
export function tabLabelFont(barWidth: number, fontScale: number, labels: readonly string[]): TabLabelFont {
  const wanted = TAB_LABEL_BASE * Math.min(Math.max(fontScale, 1), TAB_LABEL_MAX_SCALE);
  const tab = barWidth / Math.max(labels.length, 1) - LABEL_SIDE;
  const longest = Math.max(1, ...labels.map((l) => l.length));
  const fits = tab / (CHAR_EM * longest);
  const fontSize = Math.max(TAB_LABEL_MIN, Math.floor(Math.min(wanted, fits) * 10) / 10);
  return { fontSize, lineHeight: Math.round(fontSize * 1.27) };
}

/** Bar height without the bottom inset: 62 with the 14 px label line, taller with a taller label line. */
export function tabBarHeight(lineHeight: number, base: number): number {
  return base + Math.max(0, lineHeight - 14);
}
