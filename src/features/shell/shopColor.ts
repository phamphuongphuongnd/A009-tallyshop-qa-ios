import type { ShopColor } from '@/theme';

/**
 * DB shop colour key ('moss', 1C) → theme colour name ('shopMoss', 1D). Unknown / missing → moss.
 * Shared by every screen that draws a shop dot / initial (export of `@/features/shell`).
 */
export function themeShopColor(key: string | null | undefined): ShopColor {
  switch (key) {
    case 'clay':
      return 'shopClay';
    case 'lake':
      return 'shopLake';
    case 'plum':
      return 'shopPlum';
    case 'mustard':
      return 'shopMustard';
    case 'slate':
      return 'shopSlate';
    default:
      return 'shopMoss';
  }
}
