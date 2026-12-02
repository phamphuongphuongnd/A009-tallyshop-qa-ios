import { routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod, type ShopAndPeriod } from '@/state/useShopAndPeriod';
import { AppHeader, type HeaderShop } from '@/ui';

import { formatPeriod } from '../period/format';
import { themeShopColor } from './shopColor';

/** The header shop pill: the shop on screen, or 'all'. */
export function headerShop(sp: Pick<ShopAndPeriod, 'isAll' | 'shop'>): HeaderShop {
  return sp.isAll || !sp.shop ? 'all' : { name: sp.shop.name, color: themeShopColor(sp.shop.color) };
}

/**
 * Header of every tab (product.md §4): shop pill → S-03 switcher, period button "Nov 2026 ▾" → S-05, ⚙ → S-22.
 * `showPeriod={false}` on Payouts (always all time). Reads the shared shop + period itself; pass `sp` when the
 * screen already has it (saves a lookup). Insets are the screen's job (draw it under the top safe area).
 */
export function TabScreenHeader({ showPeriod = true, sp: given }: { showPeriod?: boolean; sp?: ShopAndPeriod }) {
  const own = useShopAndPeriod();
  const sp = given ?? own;
  return (
    <AppHeader
      shop={headerShop(sp)}
      period={showPeriod ? formatPeriod(sp.period) : undefined}
      onShopPress={() => router.push(routes.shopSwitcher())}
      onPeriodPress={() => router.push(routes.period())}
      onSettingsPress={() => router.push(routes.settings())}
    />
  );
}
