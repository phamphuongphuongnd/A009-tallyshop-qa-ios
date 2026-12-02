/**
 * "Explore with sample shops" — product.md §8, value for value (Nov 2026, US standard fees, sample sales tax 7 % of
 * Revenue, every label bought on Etsy). The same numbers are the engine's expected results (§3.8), so never "tidy"
 * them: a change here must change product.md §8 first.
 */
import type { ShopColor } from '../db/schema';

export interface SampleListing {
  code: string;
  name: string;
  priceCents: number;
  unitCostCents: number;
  defaultLabelCents: number;
  laborMinutes: number | null;
  variations?: { name: string; unitCostCents: number }[];
}

export interface SampleItem {
  listing: string;
  variation?: string;
  qty: number;
  unitPriceCents: number;
}

export interface SampleOrder {
  etsyOrderId: string;
  orderDate: string;
  items: SampleItem[];
  shippingCents?: number;
  shippingDiscountCents?: number;
  couponCents?: number;
  salesTaxCents: number;
  offsite?: boolean;
  /** Override; omitted = default label (largest of the order's listings). */
  labelCents?: number;
  refund?: { refundDate: string; full: boolean; amountCents: number; restockable: boolean };
}

export interface SampleShop {
  name: string;
  color: ShopColor;
  offsiteBp: number;
  laborOn: boolean;
  laborRateCents: number;
  trackFrom: string;
  openingBalanceCents: number;
  listings: SampleListing[];
  orders: SampleOrder[];
  adEntries: { listing: string | null; fromDate: string; toDate: string; spendCents: number; adRevenueCents: number; adOrders: number }[];
  overheads: { month: string; name: string; amountCents: number; chargedByEtsy: boolean; repeats: boolean }[];
  deposits: { depositDate: string; amountCents: number }[];
}

const o = (etsyOrderId: string, day: string, items: SampleItem[], rest: Omit<SampleOrder, 'etsyOrderId' | 'orderDate' | 'items'>): SampleOrder => ({
  etsyOrderId,
  orderDate: `2026-11-${day}`,
  items,
  ...rest,
});
const it = (listing: string, qty: number, unitPriceCents: number, variation?: string): SampleItem => ({ listing, qty, unitPriceCents, variation });

/** §8.1 – §8.5 Willow & Wick (candles). */
export const WILLOW_AND_WICK: SampleShop = {
  name: 'Willow & Wick',
  color: 'moss',
  offsiteBp: 1500,
  laborOn: true,
  laborRateCents: 1800,
  trackFrom: '2026-11-01',
  openingBalanceCents: 0,
  listings: [
    { code: 'L1', name: 'Lavender Soy Candle 8 oz', priceCents: 2400, unitCostCents: 650, defaultLabelCents: 480, laborMinutes: 15 },
    { code: 'L2', name: 'Cedar & Smoke Candle 12 oz', priceCents: 3400, unitCostCents: 1150, defaultLabelCents: 740, laborMinutes: 20 },
    { code: 'L3', name: 'Wax Melt Sampler', priceCents: 1200, unitCostCents: 240, defaultLabelCents: 420, laborMinutes: 5 },
    {
      code: 'L4',
      name: 'Custom Name Candle',
      priceCents: 3900,
      unitCostCents: 700,
      defaultLabelCents: 610,
      laborMinutes: 25,
      variations: [
        { name: 'Small 8 oz', unitCostCents: 700 },
        { name: 'Large 16 oz', unitCostCents: 1200 },
      ],
    },
  ],
  orders: [
    o('3401', '02', [it('L1', 1, 2400)], { shippingCents: 499, salesTaxCents: 203 }),
    o('3402', '03', [it('L2', 1, 3400)], { salesTaxCents: 238, offsite: true }),
    o('3403', '04', [it('L1', 2, 2400)], { shippingCents: 499, salesTaxCents: 371 }),
    o('3404', '05', [it('L2', 1, 3400)], { salesTaxCents: 238 }),
    o('3405', '07', [it('L4', 1, 3900, 'Small 8 oz')], { salesTaxCents: 273 }),
    o('3406', '08', [it('L3', 1, 1200), it('L1', 1, 2400)], { shippingCents: 499, salesTaxCents: 287, labelCents: 610 }),
    o('3407', '09', [it('L2', 1, 3400)], { salesTaxCents: 238 }),
    o('3408', '11', [it('L4', 1, 5200, 'Large 16 oz')], {
      salesTaxCents: 364,
      offsite: true,
      refund: { refundDate: '2026-11-15', full: false, amountCents: 1000, restockable: false },
    }),
    o('3409', '12', [it('L2', 1, 3400)], { couponCents: 340, salesTaxCents: 214 }),
    o('3410', '14', [it('L1', 1, 2400)], { shippingCents: 499, salesTaxCents: 203 }),
    o('3411', '17', [it('L2', 1, 3400)], { salesTaxCents: 238, offsite: true }),
    o('3412', '18', [it('L3', 2, 1200)], { shippingCents: 499, shippingDiscountCents: 499, salesTaxCents: 168 }),
    o('3413', '20', [it('L4', 1, 5200, 'Large 16 oz')], { salesTaxCents: 364 }),
    o('3414', '22', [it('L2', 1, 3400)], { salesTaxCents: 238 }),
    o('3415', '24', [it('L1', 1, 2400)], { shippingCents: 499, salesTaxCents: 203 }),
    o('3416', '26', [it('L2', 1, 3400)], { salesTaxCents: 238 }),
  ],
  adEntries: [
    { listing: 'L2', fromDate: '2026-11-01', toDate: '2026-11-30', spendCents: 10900, adRevenueCents: 20400, adOrders: 6 },
    { listing: 'L1', fromDate: '2026-11-01', toDate: '2026-11-30', spendCents: 1800, adRevenueCents: 4800, adOrders: 2 },
    { listing: null, fromDate: '2026-11-16', toDate: '2026-11-30', spendCents: 1500, adRevenueCents: 3400, adOrders: 1 },
  ],
  overheads: [
    { month: '2026-11', name: 'Etsy Plus', amountCents: 1000, chargedByEtsy: true, repeats: true },
    { month: '2026-11', name: 'Wax & wicks bulk order', amountCents: 8600, chargedByEtsy: false, repeats: false },
  ],
  deposits: [
    { depositDate: '2026-11-10', amountCents: 9000 },
    { depositDate: '2026-11-24', amountCents: 12000 },
  ],
};

/** §8.1 – §8.5 Second Bloom Vintage. */
export const SECOND_BLOOM_VINTAGE: SampleShop = {
  name: 'Second Bloom Vintage',
  color: 'clay',
  offsiteBp: 1200,
  laborOn: false,
  laborRateCents: 1800,
  trackFrom: '2026-11-01',
  openingBalanceCents: 0,
  listings: [
    { code: 'V1', name: '1970s Pyrex Mixing Bowl', priceCents: 4800, unitCostCents: 1200, defaultLabelCents: 1150, laborMinutes: null },
    { code: 'V2', name: 'Brass Candlestick Pair', priceCents: 3600, unitCostCents: 800, defaultLabelCents: 890, laborMinutes: null },
    { code: 'V3', name: 'Mid-century Ceramic Vase', priceCents: 6400, unitCostCents: 1500, defaultLabelCents: 1280, laborMinutes: null },
    { code: 'V4', name: 'Vintage Linen Napkins, set of 4', priceCents: 2800, unitCostCents: 500, defaultLabelCents: 520, laborMinutes: null },
  ],
  orders: [
    o('8801', '03', [it('V1', 1, 4800)], { salesTaxCents: 336 }),
    o('8802', '06', [it('V2', 1, 3600)], { salesTaxCents: 252, offsite: true }),
    o('8803', '10', [it('V3', 1, 6400)], { salesTaxCents: 448 }),
    o('8804', '13', [it('V4', 1, 2800)], { shippingCents: 599, salesTaxCents: 238 }),
    o('8805', '19', [it('V2', 1, 3600), it('V4', 1, 2800)], { salesTaxCents: 448, labelCents: 1150 }),
    o('8806', '25', [it('V1', 1, 4800)], {
      salesTaxCents: 336,
      refund: { refundDate: '2026-11-29', full: true, amountCents: 4800, restockable: true },
    }),
  ],
  adEntries: [],
  overheads: [],
  deposits: [{ depositDate: '2026-11-17', amountCents: 8000 }],
};

export const SAMPLE_SHOPS: readonly SampleShop[] = [WILLOW_AND_WICK, SECOND_BLOOM_VINTAGE];
