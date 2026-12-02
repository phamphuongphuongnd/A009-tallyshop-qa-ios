/** money, dates, fee schedule pick, metrics formatting, reports, performance. */
import { SAMPLE_PERIOD, sampleData } from '../__fixtures__/sample';
import {
  addDays,
  allocate,
  bpOf,
  buildModel,
  buildReport,
  compareRatio,
  daysInclusive,
  defaultFeeSchedule,
  divRound,
  formatRoas,
  isIsoDate,
  metrics,
  monthPeriod,
  monthsInPeriod,
  mulDivRound,
  overlapDays,
  periodPreset,
  pickFeeSchedule,
  previousPeriod,
  roundHalfUp,
  sortSchedules,
} from '..';

describe('money', () => {
  it('divRound / bpOf round half-up on exact integers', () => {
    expect(divRound(5, 10)).toBe(1);
    expect(divRound(4, 10)).toBe(0);
    expect(divRound(-5, 10)).toBe(-1);
    expect(bpOf(2899, 650)).toBe(188);
    expect(bpOf(1, 5000)).toBe(1);
    expect(bpOf(0, 650)).toBe(0);
    expect(() => divRound(1, 0)).toThrow(RangeError);
  });

  it('mulDivRound pro-rates and returns 0 for a zero denominator', () => {
    expect(mulDivRound(338, 1000, 5200)).toBe(65);
    expect(mulDivRound(780, 1000, 5200)).toBe(150);
    expect(mulDivRound(100, 1, 0)).toBe(0);
  });

  it('allocate: largest remainder, ties to the earlier part, sums to total', () => {
    expect(allocate(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(allocate(100, [1000, 2000])).toEqual([33, 67]);
    expect(allocate(1500, [2899, 10200, 2400, 5200])).toEqual([210, 739, 174, 377]);
    expect(allocate(5, [0, 0])).toEqual([5, 0]);
    expect(allocate(-10, [1, 1, 1])).toEqual([-4, -3, -3]);
    expect(allocate(7, [])).toEqual([]);
    expect(allocate(0, [3, 4])).toEqual([0, 0]);
    expect(allocate(9, [-5, 3])).toEqual([0, 9]);
    for (let t = 0; t < 50; t++) {
      const w = [t % 7, (t * 13) % 11, 3, (t * 5) % 9];
      expect(allocate(t * 37 + 1, w).reduce((a, b) => a + b, 0)).toBe(t * 37 + 1);
    }
  });

  it('compareRatio is exact; roundHalfUp keeps sign', () => {
    expect(compareRatio(854, 377, 14300, 6318)).toBe(1);
    expect(compareRatio(1, 2, 2, 4)).toBe(0);
    expect(compareRatio(1, 3, 1, 2)).toBe(-1);
    expect(roundHalfUp(-717.29)).toBe(-717);
    expect(roundHalfUp(-0.5)).toBe(-1);
    expect(roundHalfUp(2.5)).toBe(3);
  });
});

describe('dates', () => {
  it('days, overlaps and validity', () => {
    expect(daysInclusive('2026-11-16', '2026-11-30')).toBe(15);
    expect(daysInclusive('2026-11-30', '2026-11-01')).toBe(0);
    expect(overlapDays({ from: '2026-11-16', to: '2026-12-15' }, { from: '2026-11-01', to: '2026-11-30' })).toBe(15);
    expect(overlapDays({ from: '2026-10-01', to: '2026-10-31' }, { from: '2026-11-01', to: '2026-11-30' })).toBe(0);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysInclusive('2028-02-01', '2028-02-29')).toBe(29);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('11/02/2026')).toBe(false);
  });

  it('months', () => {
    expect(monthPeriod('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthsInPeriod({ from: '2026-11-15', to: '2027-02-01' })).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('S-05 presets and the comparison period', () => {
    const today = '2026-12-02';
    expect(periodPreset('thisMonth', today)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodPreset('lastMonth', today)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(periodPreset('lastMonth', '2027-01-15')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodPreset('last30', today)).toEqual({ from: '2026-11-03', to: '2026-12-02' });
    expect(periodPreset('thisQuarter', today)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(periodPreset('thisYear', today)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(periodPreset('lastYear', today)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(previousPeriod({ from: '2026-11-01', to: '2026-11-30' })).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(previousPeriod({ from: '2026-01-01', to: '2026-12-31' })).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(previousPeriod({ from: '2026-11-03', to: '2026-12-02' })).toEqual({ from: '2026-10-04', to: '2026-11-02' });
  });
});

describe('fee schedule pick', () => {
  const shop = { id: 'S', offsiteBp: 1500 };
  const begin = defaultFeeSchedule(shop, 'a');
  const jan = defaultFeeSchedule(shop, 'b', '2027-01-01');
  const sorted = sortSchedules([jan, begin]);
  it('latest effective date on or before the order date', () => {
    expect(sorted.map((s) => s.id)).toEqual(['a', 'b']);
    expect(pickFeeSchedule(sorted, '2026-12-31')!.id).toBe('a');
    expect(pickFeeSchedule(sorted, '2027-01-01')!.id).toBe('b');
    expect(pickFeeSchedule([], '2027-01-01')).toBeUndefined();
    expect(pickFeeSchedule(sortSchedules([jan]), '2026-01-01')!.id).toBe('b');
  });
  it('defaults are US standard with the shop offsite rate', () => {
    expect(defaultFeeSchedule({ id: 'T', offsiteBp: 1200 }, 'x')).toMatchObject({
      txnBp: 650,
      procBp: 300,
      procFixedCents: 25,
      renewalCents: 20,
      offsiteBp: 1200,
      offsiteCapCents: 10000,
      effectiveFrom: null,
    });
  });
});

describe('metrics formatting', () => {
  it('formatRoas', () => {
    expect(formatRoas(190)).toBe('1.90×');
    expect(formatRoas(1248)).toBe('12.48×');
    expect(formatRoas(null)).toBe('—');
    expect(formatRoas(null, 'n/a')).toBe('n/a');
  });
  it('a $0-revenue, no-ads listing is "No sales"', () => {
    expect(metrics({ revenue: 0, profitBeforeAds: 0, adSpendCents: 0, adRevenueCents: 0, netProfit: 0, units: 0 }).status).toBe('noSales');
  });
});

describe('reports (S-21)', () => {
  const model = buildModel(sampleData());
  it('month report: summary = Overview, one row per order item, sums agree', () => {
    const r = buildReport(model, ['WW', 'SB'], { kind: 'month', month: '2026-11' });
    expect(r.period).toEqual(SAMPLE_PERIOD);
    expect(r.months).toBeNull();
    expect(r.summary.shopNet).toBe(9817);
    expect(r.items).toHaveLength(24);
    const s = (f: (x: (typeof r.items)[number]) => number) => r.items.reduce((a, x) => a + f(x), 0);
    expect(s((x) => x.revenue)).toBe(87654);
    expect(s((x) => x.profitBeforeAds)).toBe(33617);
    expect(s((x) => x.txnFee + x.procFee + x.renewalFee + x.offsiteFee)).toBe(r.summary.etsyFees);
    const row3405 = r.items.find((x) => x.orderId === '3405')!;
    expect(row3405).toMatchObject({ shopName: 'Willow & Wick', listingName: 'Custom Name Candle', variationName: 'Small 8 oz', estimated: true });
    expect(r.summary.salesTax).toBe(4078 + 2058);
  });

  it('year report has 12 months that add up to the year', () => {
    const r = buildReport(model, ['WW'], { kind: 'year', year: 2026 });
    expect(r.months).toHaveLength(12);
    expect(r.months!.reduce((a, m) => a + m.revenue, 0)).toBe(r.summary.revenue);
    expect(r.months!.find((m) => m.month === '2026-11')!.shopNet).toBe(-257);
    expect(r.months!.find((m) => m.month === '2026-10')!.revenue).toBe(0);
  });
});
