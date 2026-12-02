/** S-05 hook: preset rows, select (saved for every tab, kept after closing the app), custom range check. */
import type { PeriodChoice } from '@/state/shopAndPeriod';
import { useShopAndPeriod } from '@/state/useShopAndPeriod';

import { formatPeriod } from './format';
import { checkCustomRange, periodOptions } from './periodPicker';

export function usePeriodPicker() {
  'use no memo';
  const sp = useShopAndPeriod();
  return {
    rows: periodOptions(sp.choice, sp.today),
    /** Header button text: "Nov 2026". */
    label: formatPeriod(sp.period),
    period: sp.period,
    today: sp.today,
    select: (choice: PeriodChoice) => sp.setPeriod(choice),
    checkCustom: checkCustomRange,
  };
}
