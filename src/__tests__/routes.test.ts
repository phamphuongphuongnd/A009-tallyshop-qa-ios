import { parseId, routes } from '../routes';

describe('routes', () => {
  it('builds tab paths, with optional filters', () => {
    expect(routes.overview()).toBe('/');
    expect(routes.listings()).toBe('/listings');
    expect(routes.listings({ filter: 'losing' })).toBe('/listings?filter=losing');
    expect(routes.orders({ filter: 'refunded', listingId: 4 })).toBe('/orders?filter=refunded&listingId=4');
    expect(routes.ads()).toBe('/ads');
    expect(routes.payouts()).toBe('/payouts');
  });

  it('builds paths with ids and optional query values', () => {
    expect(routes.shopNew({ first: true })).toBe('/shops/new?first=1');
    expect(routes.shopNew()).toBe('/shops/new');
    expect(routes.listing(3)).toBe('/listings/3');
    expect(routes.unitCosts(3, { variationId: 9 })).toBe('/listings/3/costs?variationId=9');
    expect(routes.refund(7)).toBe('/orders/7/refund');
    expect(routes.importStart({ kind: 'order_items', shopId: 2 })).toBe('/import?kind=order_items&shopId=2');
    expect(routes.adSpendNew({ listingId: 5 })).toBe('/ads/new?listingId=5');
    expect(routes.overheadNew({ shopId: 1, month: '2026-11' })).toBe('/settings/overheads/new?shopId=1&month=2026-11');
    expect(routes.feeSchedules(2)).toBe('/settings/fees?shopId=2');
    expect(routes.guideArticle('why etsy holds')).toBe('/guide/why%20etsy%20holds');
  });

  it('parses row ids from params', () => {
    expect(parseId('12')).toBe(12);
    expect(parseId(['5', '6'])).toBe(5);
    expect(parseId('new')).toBeNull();
    expect(parseId('0')).toBeNull();
    expect(parseId('1e3')).toBeNull();
    expect(parseId(undefined)).toBeNull();
  });
});
