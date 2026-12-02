/**
 * S-21 hook: the report preview for the shop(s) and month / year picked on S-21 (its own pickers; the screen starts
 * them from `useShopAndPeriod()` — current shop / All shops and the current month). Uses the shared model cache of
 * `@/state`, loaded far enough for repeating overheads of the report's last month.
 * Export: `exportReport(exportIO, view, format, todayIso())` from ./exportReport with `exportIO` from `@/pdf`.
 */
import { db } from '@/db/client';
import { loadEngineData } from '@/db/toEngine';
import { useTablesVersion } from '@/db/useLive';
import { reportPeriod, type EngineModel } from '@/engine';
import { cachedEngineModel, ENGINE_TABLES, throughMonthFor, todayIso } from '@/state';

import { rangeKey, reportView, type ReportRange, type ReportView } from './reportView';

const cache = new WeakMap<EngineModel, Map<string, ReportView>>();

function cachedReportView(model: EngineModel, shopIds: readonly number[], range: ReportRange): ReportView {
  let m = cache.get(model);
  if (!m) {
    m = new Map();
    cache.set(model, m);
  }
  const key = `${shopIds.join(',')}|${range.kind}|${rangeKey(range)}`;
  let v = m.get(key);
  if (!v) {
    v = reportView(model, shopIds, range);
    m.set(key, v);
  }
  return v;
}

export function useReport(shopIds: readonly number[], range: ReportRange): ReportView {
  'use no memo';
  const version = useTablesVersion(ENGINE_TABLES);
  const ids = [...shopIds];
  const throughMonth = throughMonthFor(reportPeriod(range), todayIso());
  const model = cachedEngineModel(ids, throughMonth, version, () => loadEngineData(db, { shopIds: ids, throughMonth }));
  return cachedReportView(model, ids, range);
}
