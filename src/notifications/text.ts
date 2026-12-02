/**
 * S-22 Reminders wording (pure, unit-tested): "Sunday · 7:00 PM", weekday names for the day picker.
 */
import { t } from '@/i18n';

import { parseTime, type Reminders } from './reminders';

/** 0 = Sunday … 6 = Saturday (same numbering as `reminders.weeklyAdsDay`). */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export function weekdayName(day: number): string {
  return t(`system:weekdays.${(((day % 7) + 7) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6}`);
}

/** '19:00' → "7:00 PM" (the app is US English). */
export function formatTime12(hhmm: string): string {
  const { hour, minute } = parseTime(hhmm);
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** Hour + minute (time picker result) → 'HH:MM'. */
export function toHhmm(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** S-22 row "Weekly ad spend reminder": "Sunday · 7:00 PM" · "Off". */
export function weeklyAdsSubtitle(r: Reminders): string {
  if (!r.weeklyAds) return t('system:s22.rows.off');
  return t('system:s22.rows.weeklyAdsOn', { day: weekdayName(r.weeklyAdsDay), time: formatTime12(r.weeklyAdsTime) });
}
