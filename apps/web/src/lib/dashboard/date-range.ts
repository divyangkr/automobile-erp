import type { DateRange, IsoDate } from '@erp/shared-types';

export type RangePreset = 'today' | 'this_week' | 'this_month' | 'custom';

/** The period picker on every page that has one. */
export const RANGE_PRESETS: { value: RangePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'custom', label: 'Custom dates' },
];

function toIsoDate(date: Date): IsoDate {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Today's date on this device. */
export function localToday(now: Date = new Date()): IsoDate {
  return toIsoDate(now);
}

/** The date range for a preset, up to today. */
export function presetRange(preset: Exclude<RangePreset, 'custom'>, now: Date = new Date()): DateRange {
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = toIsoDate(now);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'this_week': {
      // Weeks start on Monday.
      const sinceMonday = (now.getDay() + 6) % 7;
      return { from: toIsoDate(new Date(year, month, now.getDate() - sinceMonday)), to: today };
    }
    case 'this_month':
      return { from: toIsoDate(new Date(year, month, 1)), to: today };
  }
}

/** Whole days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
