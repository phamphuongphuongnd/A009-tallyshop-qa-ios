/** Waterfall Revenue → Net profit (S-04, S-07) and "Per sale" (S-07). */
import { roundHalfUp } from './money';

export type WaterfallKey = 'revenue' | 'etsyFees' | 'labels' | 'unitCosts' | 'refunds' | 'etsyAds' | 'netProfit';

export interface WaterfallStep {
  key: WaterfallKey;
  /** Signed amount: revenue and net as they are, costs negative. */
  amountCents: number;
  /** Bar from `startCents` to `endCents` (cumulative). */
  startCents: number;
  endCents: number;
}

export interface WaterfallInput {
  revenue: number;
  etsyFees: number;
  labels: number;
  unitCosts: number;
  refunds: number;
  adSpendCents: number;
}

export function waterfall(t: WaterfallInput): WaterfallStep[] {
  const steps: WaterfallStep[] = [{ key: 'revenue', amountCents: t.revenue, startCents: 0, endCents: t.revenue }];
  let run = t.revenue;
  const costs: [WaterfallKey, number][] = [
    ['etsyFees', t.etsyFees],
    ['labels', t.labels],
    ['unitCosts', t.unitCosts],
    ['refunds', t.refunds],
    ['etsyAds', t.adSpendCents],
  ];
  for (const [key, c] of costs) {
    steps.push({ key, amountCents: -c, startCents: run, endCents: run - c });
    run -= c;
  }
  steps.push({ key: 'netProfit', amountCents: run, startCents: 0, endCents: run });
  return steps;
}

export interface PerSale {
  avgPrice: number;
  etsyFees: number;
  label: number;
  unitCost: number;
  refunds: number;
  ads: number;
  net: number;
  /** null when labor is off. */
  labor: number | null;
  afterLabor: number | null;
}

export interface PerSaleInput extends WaterfallInput {
  units: number;
  netProfit: number;
  labor?: number | null;
  profitAfterLabor?: number | null;
}

/** Each figure ÷ units sold, rounded to the cent; null when nothing sold. */
export function perSale(t: PerSaleInput): PerSale | null {
  if (t.units <= 0) return null;
  const d = (x: number) => roundHalfUp(x / t.units);
  return {
    avgPrice: d(t.revenue),
    etsyFees: d(t.etsyFees),
    label: d(t.labels),
    unitCost: d(t.unitCosts),
    refunds: d(t.refunds),
    ads: d(t.adSpendCents),
    net: d(t.netProfit),
    labor: t.labor == null ? null : d(t.labor),
    afterLabor: t.profitAfterLabor == null ? null : d(t.profitAfterLabor),
  };
}

/** Adapter: a ListingPeriodResult (label / unitCost / refunds / labor named per Listing). */
export function listingWaterfallInput(l: {
  revenue: number;
  etsyFees: number;
  label: number;
  unitCost: number;
  refunds: number;
  adSpendCents: number;
  units: number;
  netProfit: number;
  labor: number | null;
  profitAfterLabor: number | null;
}): PerSaleInput {
  return {
    revenue: l.revenue,
    etsyFees: l.etsyFees,
    labels: l.label,
    unitCosts: l.unitCost,
    refunds: l.refunds,
    adSpendCents: l.adSpendCents,
    units: l.units,
    netProfit: l.netProfit,
    labor: l.labor,
    profitAfterLabor: l.profitAfterLabor,
  };
}
