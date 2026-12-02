/**
 * Money text inside sentences built by the view-models ("Shop-wide Nov 16–30 (estimated split) · $7.39"): the UI kit's
 * formatter (true minus "−$50.21", thousands commas). Imported from the file, not `@/ui`, so view-models load no
 * components.
 */
import { formatMoney } from '@/ui/format';

export const money = formatMoney;

/** Margin as a percentage with one decimal (−0.214 → −21.4); null stays null. */
export function marginPct(margin: number | null): number | null {
  return margin === null ? null : Math.round(margin * 1000) / 10;
}

/** What the view-models need of a shop row (DB `Shop` fits). */
export interface ShopMeta {
  id: number | string;
  name: string;
  color?: string;
}

export function shopNameMap(shops: readonly ShopMeta[]): Map<number | string, ShopMeta> {
  return new Map(shops.map((s) => [s.id, s] as const));
}
