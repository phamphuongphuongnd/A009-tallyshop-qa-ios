import i18n, { t } from '@/i18n';

import { ERROR_CODES, errorKey } from '../common';
import { SHOP_COLORS } from '../shopService';
import { OVERHEAD_SUGGESTIONS } from '../../../overheads/logic/overheadService';

describe('2A messages (listings.json)', () => {
  it('every error code has an English message', () => {
    for (const code of ERROR_CODES) {
      expect(i18n.exists(errorKey(code), { count: 2 })).toBe(true);
      expect(t(errorKey(code) as never, { count: 2, max: 40 })).not.toMatch(/errors\.|\{\{/);
    }
  });

  it('uses product.md wording', () => {
    expect(t('listings:errors.shopNameTaken')).toBe('You already have a shop with this name.');
    expect(t('listings:errors.etsyIdTaken')).toBe('Another listing already uses this Etsy ID.');
    expect(t('listings:errors.listingHasOrders', { count: 7 })).toBe('Archive instead — this listing has 7 orders.');
    expect(t('listings:errors.listingHasOrders', { count: 1 })).toBe('Archive instead — this listing has 1 order.');
    expect(t('listings:s08.recalculated', { count: 7 })).toBe('Recalculated 7 orders.');
    expect(t('listings:s20a.recalcTitle', { count: 214 })).toBe('Recalculate 214 orders?');
    const orders = t('listings:s02.deleteOrders', { count: 214 });
    const listings = t('listings:s02.deleteListings', { count: 12 });
    expect(t('listings:s02.deleteBody', { name: 'Willow & Wick', orders, listings })).toBe(
      "Delete Willow & Wick and its 214 orders, 12 listings, ads and deposits? This can't be undone.",
    );
    expect(t('listings:s02.needOneShop')).toBe('You need at least one shop.');
    expect(t('listings:s19.emptyBody')).toBe("Costs that don't belong to one listing, like Etsy Plus or bulk supplies. They only reduce shop profit.");
  });

  it('has a label for every shop colour and overhead quick pick', () => {
    for (const c of SHOP_COLORS) expect(i18n.exists(`listings:s02.colors.${c}`)).toBe(true);
    for (const s of OVERHEAD_SUGGESTIONS) expect(i18n.exists(`listings:s19a.suggestions.${s.key}`)).toBe(true);
  });
});
