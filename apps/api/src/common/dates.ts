import type { DateRange, IsoDate } from '@erp/shared-types';

/** The dealership works on India time, so "today" and month boundaries use Asia/Kolkata. */
export const BUSINESS_TIME_ZONE = 'Asia/Kolkata';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Calendar date in India for a timestamp: "2026-12-07T20:00:00Z" → "2026-12-08". */
export function indiaDate(timestamp: string | Date): IsoDate {
  return dateFormatter.format(typeof timestamp === 'string' ? new Date(timestamp) : timestamp);
}

export function todayInIndia(now: Date = new Date()): IsoDate {
  return indiaDate(now);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** Whole days from one date to another; negative when `to` is earlier. */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Inclusive on both ends. ISO dates compare correctly as strings. */
export function inRange(date: IsoDate, range: DateRange): boolean {
  return date >= range.from && date <= range.to;
}

/** The default dashboard period: the 1st of the current month to today. */
export function monthToDate(today: IsoDate): DateRange {
  return { from: `${today.slice(0, 7)}-01`, to: today };
}
