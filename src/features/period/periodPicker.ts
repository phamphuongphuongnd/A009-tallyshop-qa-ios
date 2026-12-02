/** S-05 Period picker: the preset rows, the custom range row and its checks. */
import { isIsoDate, periodPreset, type IsoDate, type PeriodPreset } from '@/engine';
import { t } from '@/i18n';
import { PERIOD_PRESETS, maxCustomTo, validateCustomRange, type CustomRangeError, type PeriodChoice } from '@/state/shopAndPeriod';

import { formatPeriod, formatRange } from './format';

export interface PeriodOptionRow {
  key: PeriodPreset | 'custom';
  /** "This month". */
  label: string;
  /** Dates it covers today: "Dec 2026", "Nov 3 – Dec 2, 2026"; custom row: the saved range or null. */
  detail: string | null;
  selected: boolean;
  /** The choice to save when tapped (custom → opens the 2-date picker instead). */
  choice: PeriodChoice | null;
}

export function periodOptions(current: PeriodChoice, today: IsoDate): PeriodOptionRow[] {
  const rows: PeriodOptionRow[] = PERIOD_PRESETS.map((preset) => ({
    key: preset,
    label: t(`profit:s05.presets.${preset}`),
    detail: formatPeriod(periodPreset(preset, today)),
    selected: current.kind === 'preset' && current.preset === preset,
    choice: { kind: 'preset', preset },
  }));
  rows.push({
    key: 'custom',
    label: t('profit:s05.custom'),
    detail: current.kind === 'custom' ? formatRange(current.from, current.to, true) : null,
    selected: current.kind === 'custom',
    choice: null,
  });
  return rows;
}

export interface CustomRangeCheck {
  error: CustomRangeError | null;
  /** Message under the "To" field. */
  message: string | null;
  /** Latest "To" the date picker should allow for this "From". */
  maxTo: IsoDate | null;
  choice: PeriodChoice | null;
}

/** Custom range… sheet: to ≥ from, at most 3 years. Start of the custom picker = the period on screen. */
export function checkCustomRange(from: string, to: string): CustomRangeCheck {
  const error = validateCustomRange(from, to);
  return {
    error,
    message: error ? t(`profit:s05.errors.${error}`) : null,
    maxTo: isIsoDate(from) ? maxCustomTo(from) : null,
    choice: error ? null : { kind: 'custom', from, to },
  };
}
