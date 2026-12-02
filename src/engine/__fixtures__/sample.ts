/**
 * product.md §8 sample shops (Nov 2026) as EngineData, plus the expected numbers of §8.3 – §8.5
 * (= output of `node docs/sample-reference.js`). Also the data behind "Explore with sample shops".
 */
import { defaultFeeSchedule } from '../feeSchedule';
import { bpOf } from '../money';
import type { AdEntry, Deposit, EngineData, Listing, Order, OrderItem, Overhead, Refund, Shop, UnitCost, Variation } from '../types';

export const SAMPLE_PERIOD = { from: '2026-11-01', to: '2026-11-30' };

export const shops: Shop[] = [
  {
    id: 'WW',
    name: 'Willow & Wick',
    offsiteBp: 1500,
    offsiteOptedOut: false,
    laborOn: true,
    laborRateCents: 1800,
    trackFrom: '2026-11-01',
    openingBalanceCents: 0,
  },
  {
    id: 'SB',
    name: 'Second Bloom Vintage',
    offsiteBp: 1200,
    offsiteOptedOut: false,
    laborOn: false,
    laborRateCents: 0,
    trackFrom: '2026-11-01',
    openingBalanceCents: 0,
  },
];

const L = (id: string, shopId: string, name: string, defaultLabelCents: number, laborMinutes: number): Listing => ({
  id,
  shopId,
  name,
  defaultLabelCents,
  laborMinutes,
});

export const listings: Listing[] = [
  L('L1', 'WW', 'Lavender Soy Candle 8 oz', 480, 15),
  L('L2', 'WW', 'Cedar & Smoke Candle 12 oz', 740, 20),
  L('L3', 'WW', 'Wax Melt Sampler', 420, 5),
  L('L4', 'WW', 'Custom Name Candle', 610, 25),
  L('V1', 'SB', '1970s Pyrex Mixing Bowl', 1150, 0),
  L('V2', 'SB', 'Brass Candlestick Pair', 890, 0),
  L('V3', 'SB', 'Mid-century Ceramic Vase', 1280, 0),
  L('V4', 'SB', 'Vintage Linen Napkins, set of 4', 520, 0),
];

export const variations: Variation[] = [
  { id: 'L4-S', listingId: 'L4', name: 'Small 8 oz' },
  { id: 'L4-L', listingId: 'L4', name: 'Large 16 oz' },
];

const cost = (listingId: string, costCents: number, variationId: string | null = null): UnitCost => ({
  id: `${listingId}-${variationId ?? 'base'}`,
  listingId,
  variationId,
  effectiveFrom: null,
  costCents,
});

export const unitCosts: UnitCost[] = [
  cost('L1', 650),
  cost('L2', 1150),
  cost('L3', 240),
  cost('L4', 700),
  cost('L4', 700, 'L4-S'),
  cost('L4', 1200, 'L4-L'),
  cost('V1', 1200),
  cost('V2', 800),
  cost('V3', 1500),
  cost('V4', 500),
];

type ItemSpec = [listingId: string, qty: number, unitPriceCents: number, variationId?: string];
type OrderSpec = [
  id: string,
  shopId: string,
  date: string,
  items: ItemSpec[],
  ship: number,
  shipDisc: number,
  coupon: number,
  offsite: boolean,
  labelOverride?: number,
];

const ORDER_SPECS: OrderSpec[] = [
  ['3401', 'WW', '2026-11-02', [['L1', 1, 2400]], 499, 0, 0, false],
  ['3402', 'WW', '2026-11-03', [['L2', 1, 3400]], 0, 0, 0, true],
  ['3403', 'WW', '2026-11-04', [['L1', 2, 2400]], 499, 0, 0, false],
  ['3404', 'WW', '2026-11-05', [['L2', 1, 3400]], 0, 0, 0, false],
  ['3405', 'WW', '2026-11-07', [['L4', 1, 3900, 'L4-S']], 0, 0, 0, false],
  ['3406', 'WW', '2026-11-08', [['L3', 1, 1200], ['L1', 1, 2400]], 499, 0, 0, false, 610],
  ['3407', 'WW', '2026-11-09', [['L2', 1, 3400]], 0, 0, 0, false],
  ['3408', 'WW', '2026-11-11', [['L4', 1, 5200, 'L4-L']], 0, 0, 0, true],
  ['3409', 'WW', '2026-11-12', [['L2', 1, 3400]], 0, 0, 340, false],
  ['3410', 'WW', '2026-11-14', [['L1', 1, 2400]], 499, 0, 0, false],
  ['3411', 'WW', '2026-11-17', [['L2', 1, 3400]], 0, 0, 0, true],
  ['3412', 'WW', '2026-11-18', [['L3', 2, 1200]], 499, 499, 0, false],
  ['3413', 'WW', '2026-11-20', [['L4', 1, 5200, 'L4-L']], 0, 0, 0, false],
  ['3414', 'WW', '2026-11-22', [['L2', 1, 3400]], 0, 0, 0, false],
  ['3415', 'WW', '2026-11-24', [['L1', 1, 2400]], 499, 0, 0, false],
  ['3416', 'WW', '2026-11-26', [['L2', 1, 3400]], 0, 0, 0, false],
  ['8801', 'SB', '2026-11-03', [['V1', 1, 4800]], 0, 0, 0, false],
  ['8802', 'SB', '2026-11-06', [['V2', 1, 3600]], 0, 0, 0, true],
  ['8803', 'SB', '2026-11-10', [['V3', 1, 6400]], 0, 0, 0, false],
  ['8804', 'SB', '2026-11-13', [['V4', 1, 2800]], 599, 0, 0, false],
  ['8805', 'SB', '2026-11-19', [['V2', 1, 3600], ['V4', 1, 2800]], 0, 0, 0, false, 1150],
  ['8806', 'SB', '2026-11-25', [['V1', 1, 4800]], 0, 0, 0, false],
];

/** Sample sales tax: 7% of Revenue, rounded. */
export const SAMPLE_TAX_BP = 700;

export const orders: Order[] = [];
export const orderItems: OrderItem[] = [];
for (const [id, shopId, date, items, ship, shipDisc, coupon, offsite, labelOverride] of ORDER_SPECS) {
  const revenue = items.reduce((a, [, q, p]) => a + q * p, 0) - coupon + ship - shipDisc;
  orders.push({
    id,
    shopId,
    etsyOrderId: id,
    orderDate: date,
    shippingCents: ship,
    shippingDiscountCents: shipDisc,
    couponCents: coupon,
    giftWrapCents: 0,
    salesTaxCents: bpOf(revenue, SAMPLE_TAX_BP),
    offsite,
    labelCents: labelOverride ?? null,
    labelOnEtsy: true,
    procFeeActualCents: null,
    source: 'manual',
  });
  items.forEach(([listingId, qty, unitPriceCents, variationId], i) => {
    orderItems.push({
      id: `${id}-${i + 1}`,
      orderId: id,
      listingId,
      variationId: variationId ?? null,
      qty,
      unitPriceCents,
      itemDiscountCents: 0,
    });
  });
}

export const refunds: Refund[] = [
  { id: 'R3408', orderId: '3408', refundDate: '2026-11-15', amountCents: 1000, restockable: false, returnLabelCents: 0, returnLabelOnEtsy: false },
  { id: 'R8806', orderId: '8806', refundDate: '2026-11-29', amountCents: 4800, restockable: true, returnLabelCents: 0, returnLabelOnEtsy: false },
];

export const adEntries: AdEntry[] = [
  { id: 'A1', shopId: 'WW', listingId: 'L2', fromDate: '2026-11-01', toDate: '2026-11-30', spendCents: 10900, adRevenueCents: 20400, adOrders: 6 },
  { id: 'A2', shopId: 'WW', listingId: 'L1', fromDate: '2026-11-01', toDate: '2026-11-30', spendCents: 1800, adRevenueCents: 4800, adOrders: 2 },
  { id: 'A3', shopId: 'WW', listingId: null, fromDate: '2026-11-16', toDate: '2026-11-30', spendCents: 1500, adRevenueCents: 3400, adOrders: 1 },
];

export const overheads: Overhead[] = [
  { id: 'O1', shopId: 'WW', month: '2026-11', name: 'Etsy Plus', amountCents: 1000, repeats: true, chargedByEtsy: true },
  { id: 'O2', shopId: 'WW', month: '2026-11', name: 'Wax & wicks bulk order', amountCents: 8600, chargedByEtsy: false },
];

export const deposits: Deposit[] = [
  { id: 'D1', shopId: 'WW', depositDate: '2026-11-10', amountCents: 9000 },
  { id: 'D2', shopId: 'WW', depositDate: '2026-11-24', amountCents: 12000 },
  { id: 'D3', shopId: 'SB', depositDate: '2026-11-17', amountCents: 8000 },
];

/** A fresh copy every call, so tests may mutate it. */
export function sampleData(): EngineData {
  const data: EngineData = {
    shops,
    feeSchedules: shops.map((s) => defaultFeeSchedule(s, `FS-${String(s.id)}`)),
    listings,
    variations,
    unitCosts,
    orders,
    orderItems,
    refunds,
    adEntries,
    overheads,
    deposits,
  };
  return JSON.parse(JSON.stringify(data)) as EngineData;
}

// ---- Expected numbers (product.md §8.3 – §8.5) ----

/** §8.3: id, tax, revenue, txn, proc, renew, offsite, label, cost, refundNet, profitBeforeAds, payout. */
export const EXPECTED_ORDERS: [string, number, number, number, number, number, number, number, number, number, number, number][] = [
  ['3401', 203, 2899, 188, 118, 20, 0, 480, 650, 0, 1443, 2093],
  ['3402', 238, 3400, 221, 134, 20, 510, 740, 1150, 0, 625, 1775],
  ['3403', 371, 5299, 344, 195, 40, 0, 480, 1300, 0, 2940, 4240],
  ['3404', 238, 3400, 221, 134, 20, 0, 740, 1150, 0, 1135, 2285],
  ['3405', 273, 3900, 254, 150, 20, 0, 610, 700, 0, 2166, 2866],
  ['3406', 287, 4099, 266, 157, 40, 0, 610, 890, 0, 2136, 3026],
  ['3407', 238, 3400, 221, 134, 20, 0, 740, 1150, 0, 1135, 2285],
  ['3408', 364, 5200, 338, 192, 20, 780, 610, 1200, 748, 1312, 3260],
  ['3409', 214, 3060, 199, 123, 20, 0, 740, 1150, 0, 828, 1978],
  ['3410', 203, 2899, 188, 118, 20, 0, 480, 650, 0, 1443, 2093],
  ['3411', 238, 3400, 221, 134, 20, 510, 740, 1150, 0, 625, 1775],
  ['3412', 168, 2400, 156, 102, 40, 0, 420, 480, 0, 1202, 1682],
  ['3413', 364, 5200, 338, 192, 20, 0, 610, 1200, 0, 2840, 4040],
  ['3414', 238, 3400, 221, 134, 20, 0, 740, 1150, 0, 1135, 2285],
  ['3415', 203, 2899, 188, 118, 20, 0, 480, 650, 0, 1443, 2093],
  ['3416', 238, 3400, 221, 134, 20, 0, 740, 1150, 0, 1135, 2285],
  ['8801', 336, 4800, 312, 179, 20, 0, 1150, 1200, 0, 1939, 3139],
  ['8802', 252, 3600, 234, 141, 20, 432, 890, 800, 0, 1083, 1883],
  ['8803', 448, 6400, 416, 230, 20, 0, 1280, 1500, 0, 2954, 4454],
  ['8804', 238, 3399, 221, 134, 20, 0, 520, 500, 0, 2004, 2504],
  ['8805', 448, 6400, 416, 230, 40, 0, 1150, 1300, 0, 3264, 4564],
  ['8806', 336, 4800, 312, 179, 20, 0, 1150, 1200, 3109, -1170, 3139],
];

/** §8.4: id, units, revenue, fees, label, cost, refunds, pba, adSpend, net, margin‰ (×1000, 1 decimal %), ROAS, BE, chip, labor, afterLabor. */
export interface ExpectedListing {
  id: string;
  units: number;
  revenue: number;
  fees: number;
  label: number;
  cost: number;
  refunds: number;
  pba: number;
  ad: number;
  net: number;
  marginPct: string;
  roas: string;
  be: string;
  chip: string;
  labor: number | null;
  afterLabor: number | null;
}

const row = (
  id: string,
  units: number,
  revenue: number,
  fees: number,
  label: number,
  cost: number,
  refunds: number,
  pba: number,
  ad: number,
  net: number,
  marginPct: string,
  roas: string,
  be: string,
  chip: string,
  labor: number | null,
  afterLabor: number | null,
): ExpectedListing => ({ id, units, revenue, fees, label, cost, refunds, pba, ad, net, marginPct, roas, be, chip, labor, afterLabor });

export const EXPECTED_LISTINGS: ExpectedListing[] = [
  row('L1', 6, 16729, 1859, 2327, 3900, 0, 8643, 2010, 6633, '39.6', '2.62×', '1.94×', 'profitable', 2700, 3933),
  row('L2', 7, 23460, 3612, 5180, 8050, 0, 6618, 11639, -5021, '-21.4', '1.90×', '3.54×', 'losingMoney', 4200, -9221),
  row('L3', 3, 3766, 459, 623, 720, 0, 1964, 174, 1790, '47.5', '2.26×', '1.92×', 'profitable', 450, 1340),
  row('L4', 3, 14300, 2304, 1830, 3100, 748, 6318, 377, 5941, '41.5', '2.27×', '2.26×', 'profitable', 2250, 3691),
  row('V1', 2, 9600, 1022, 2300, 2400, 3109, 769, 0, 769, '8.0', '—', '12.48×', 'noAds', null, null),
  row('V2', 2, 7200, 1210, 1537, 1600, 0, 2853, 0, 2853, '39.6', '—', '2.52×', 'noAds', null, null),
  row('V3', 1, 6400, 666, 1280, 1500, 0, 2954, 0, 2954, '46.2', '—', '2.17×', 'noAds', null, null),
  row('V4', 2, 6199, 678, 1023, 1000, 0, 3498, 0, 3498, '56.4', '—', '1.77×', 'noAds', null, null),
];

/** §8.4 Estimated split of the whole-shop entry (Nov 16–30). */
export const EXPECTED_SPLIT = {
  revenue: { L1: 2899, L2: 10200, L3: 2400, L4: 5200 },
  spend: { L1: 210, L2: 739, L3: 174, L4: 377 },
  adRevenue: { L1: 476, L2: 1676, L3: 394, L4: 854 },
};

/** §8.5 */
export const EXPECTED_SHOPS = {
  WW: { revenue: 58255, pba: 23543, ad: 14200, listingsNet: 9343, overheads: 9600, shopNet: -257, roas: '2.01×', be: '2.47×', held: 3113 },
  SB: { revenue: 29399, pba: 10074, ad: 0, listingsNet: 10074, overheads: 0, shopNet: 10074, roas: '—', be: '2.92×', held: 7374 },
  ALL: { revenue: 87654, pba: 33617, ad: 14200, listingsNet: 19417, overheads: 9600, shopNet: 9817, roas: '2.01×', be: '2.61×', held: 10487 },
};
