/** ROAS, Break-even ROAS, margin and the status chip (product.md §3.4). */
import { compareRatio, divRound } from './money';

/** One chip, always shown with icon + text in the UI. */
export type StatusChip = 'noSales' | 'losesBeforeAds' | 'losingMoney' | 'belowBreakEven' | 'noAds' | 'profitable';

export const STATUS_TEXT: Record<StatusChip, string> = {
  noSales: 'No sales',
  losesBeforeAds: 'Loses money before ads',
  losingMoney: 'Losing money',
  belowBreakEven: 'Below break-even',
  noAds: 'No ads',
  profitable: 'Profitable',
};

export interface ProfitFigures {
  revenue: number;
  profitBeforeAds: number;
  adSpendCents: number;
  adRevenueCents: number;
  netProfit: number;
  units: number;
}

export interface Metrics {
  /** NetProfit / Revenue; null when Revenue = 0. */
  margin: number | null;
  /** AdRevenue / AdSpend; null ("—") when AdSpend = 0. */
  roas: number | null;
  /** Revenue / ProfitBeforeAds; null ("n/a") when ProfitBeforeAds ≤ 0. */
  breakEvenRoas: number | null;
  /** ROAS × 100 rounded half-up on exact integers (display "1.90×" without float error). */
  roasHundredths: number | null;
  breakEvenHundredths: number | null;
  status: StatusChip;
  /** Filter flags (S-06 chips). */
  losing: boolean;
  belowBreakEven: boolean;
  noAds: boolean;
}

/**
 * Chip priority: No sales (nothing sold, no ads) → Loses money before ads (ProfitBeforeAds ≤ 0 with sales) →
 * Losing money (Net < 0) → Below break-even (ROAS < break-even) → No ads → Profitable.
 */
export function metrics(f: ProfitFigures): Metrics {
  const noAds = f.adSpendCents === 0;
  const roas = noAds ? null : f.adRevenueCents / f.adSpendCents;
  const breakEvenRoas = f.profitBeforeAds > 0 ? f.revenue / f.profitBeforeAds : null;
  const margin = f.revenue !== 0 ? f.netProfit / f.revenue : null;
  const losing = f.netProfit < 0;
  // ROAS < BE ⇔ adRev × pba < revenue × spend (exact integers). pba ≤ 0 → any ad spend is below break-even.
  const belowBreakEven =
    !noAds &&
    (f.profitBeforeAds <= 0 || compareRatio(f.adRevenueCents, f.adSpendCents, f.revenue, f.profitBeforeAds) < 0);
  let status: StatusChip;
  if (f.units === 0 && noAds && f.revenue === 0) status = 'noSales';
  else if (f.units > 0 && f.profitBeforeAds <= 0) status = 'losesBeforeAds';
  else if (losing) status = 'losingMoney';
  else if (belowBreakEven) status = 'belowBreakEven';
  else if (noAds) status = 'noAds';
  else status = 'profitable';
  return {
    margin,
    roas,
    breakEvenRoas,
    roasHundredths: noAds ? null : divRound(f.adRevenueCents * 100, f.adSpendCents),
    breakEvenHundredths: f.profitBeforeAds > 0 ? divRound(f.revenue * 100, f.profitBeforeAds) : null,
    status,
    losing,
    belowBreakEven,
    noAds,
  };
}

/** Hundredths → "1.90×"; null → "—" (ROAS) or pass "n/a" (break-even). */
export function formatRoas(hundredths: number | null, none = '—'): string {
  if (hundredths === null) return none;
  const sign = hundredths < 0 ? '-' : '';
  const h = Math.abs(hundredths);
  return `${sign}${Math.floor(h / 100)}.${String(h % 100).padStart(2, '0')}×`;
}
