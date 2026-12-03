import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Href } from 'expo-router';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod, type ShopAndPeriod } from '@/state/useShopAndPeriod';
import { useTheme } from '@/theme';
import { FAB_MARGIN } from './snackOffset';
import { Fab, IconAds, IconImport, IconListings, IconOrders, IconPayouts, IconPlus, ListGroup, ListRow, Sheet, type IconComponent } from '@/ui';

export type AddAction = 'addOrder' | 'importCsv' | 'addAdSpend' | 'addDeposit' | 'newListing';

/** §4 "+" menu order. */
export const ADD_ACTIONS: readonly AddAction[] = ['addOrder', 'importCsv', 'addAdSpend', 'addDeposit', 'newListing'];

const ICONS: Record<AddAction, IconComponent> = {
  addOrder: IconOrders,
  importCsv: IconImport,
  addAdSpend: IconAds,
  addDeposit: IconPayouts,
  newListing: IconListings,
};

/** Route of a "+" action for one shop. */
export function addActionHref(action: AddAction, shopId: number): Href {
  switch (action) {
    case 'addOrder':
      return routes.orderNew({ shopId });
    case 'importCsv':
      return routes.importStart({ shopId });
    case 'addAdSpend':
      return routes.adSpendNew({ shopId });
    case 'addDeposit':
      return routes.depositNew({ shopId });
    case 'newListing':
      return routes.listingNew({ shopId });
  }
}

/** Space the FAB needs at the bottom of a scrolling tab (FAB 58 + 16 margin + a little air). */
export const FAB_SPACE = 96;

/**
 * Floating "+" (§4) with its menu: Add order · Import CSV · Add ad spend · Add deposit · New listing. In All shops the
 * menu then asks "Which shop?" before opening the form for that shop (route param `shopId`). Place it as the last
 * child of the tab screen's root (absolute, bottom-right); leave `FAB_SPACE` at the bottom of the scroll content and
 * call `useSnackbarAboveFab()` so Undo stays above it (B-05).
 */
export function AddMenu({ sp: given }: { sp?: ShopAndPeriod }) {
  const own = useShopAndPeriod();
  const sp = given ?? own;
  const { size } = useTheme();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<AddAction | null>(null);

  const close = () => {
    setOpen(false);
    setPending(null);
  };
  const go = (action: AddAction, shopId: number) => {
    close();
    router.push(addActionHref(action, shopId));
  };
  const pick = (action: AddAction) => {
    if (!sp.isAll && sp.shop) return go(action, sp.shop.id);
    if (sp.activeShops.length === 1) return go(action, sp.activeShops[0].id);
    setPending(action);
  };

  return (
    <>
      <View style={[styles.fab, { right: FAB_MARGIN, bottom: FAB_MARGIN, width: size.fab }]} pointerEvents="box-none">
        <Fab icon={IconPlus} accessibilityLabel={t('profit:addMenu.fab')} onPress={() => setOpen(true)} />
      </View>
      <Sheet visible={open} onClose={close} title={pending ? t('profit:addMenu.whichShop') : t('profit:addMenu.title')}>
        <ListGroup>
          {pending
            ? sp.activeShops.map((s) => <ListRow key={s.id} title={s.name} chevron onPress={() => go(pending, s.id)} />)
            : ADD_ACTIONS.map((a) => <ListRow key={a} title={t(`profit:addMenu.${a}`)} icon={ICONS[a]} chevron onPress={() => pick(a)} />)}
        </ListGroup>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  fab: { position: 'absolute' },
});
