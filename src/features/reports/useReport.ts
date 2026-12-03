/**
 * S-21 hook: the report preview for the shop(s) and month / year picked on S-21 (its own pickers; the screen starts
 * them from `useShopAndPeriod()` — current shop / All shops and the current month). Uses the ONE shared engine model
 * of `@/state` (all shops; loaded far enough for repeating overheads of the report's last month), the view memoised
 * per (model, shops, range).
 * Export: `exportReport(exportIO, view, format, todayIso())` from ./exportReport with `exportIO` from `@/pdf`.
 */
import { reportPeriod } from '@/engine';
import { memoForModel, throughMonthFor, todayIso, useSharedModel } from '@/state';

import { rangeKey, reportView, type ReportRange, type ReportView } from './reportView';

export function useReport(shopIds: readonly number[], range: ReportRange): ReportView {
  'use no memo';
  const { model } = useSharedModel({ throughMonth: throughMonthFor(reportPeriod(range), todayIso()) });
  const ids = [...shopIds];
  return memoForModel(model, `2d-report|${ids.join(',')}|${range.kind}|${rangeKey(range)}`, () => reportView(model, ids, range));
}
