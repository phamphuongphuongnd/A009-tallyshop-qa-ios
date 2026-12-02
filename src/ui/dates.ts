/** Pure ISO date helpers of the date fields (DateField.tsx); no React Native imports so Jest can load them alone. */

/** 'YYYY-MM-DD' ⇄ local Date at noon (no DST edge). */
export const isoToDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1, 12);
};
export const dateToIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** `iso` kept inside [min, max] (ISO strings compare as dates). */
export function clampIso(iso: string, min?: string, max?: string): string {
  if (min && iso < min) return min;
  if (max && iso > max) return max;
  return iso;
}

/** A range is wrong only when both ends are set and the start is after the end. */
export const rangeOrderError = (from: string | null, to: string | null) => !!from && !!to && from > to;
