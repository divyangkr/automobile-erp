import type { IsoDate } from '@erp/shared-types';
import { daysBetween, localToday } from '@/lib/dashboard/date-range';
import { formatShortDate, plural } from '@/lib/format';

/** Headings for dated lists on phones. Dates are parsed by hand, so no time zone can shift the day. */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "December", or "December 2025" for another year. */
export function monthLabel(date: IsoDate, today = localToday()): string {
  const [year, month] = date.split('-');
  return `${MONTHS[Number(month) - 1]}${year === today.slice(0, 4) ? '' : ` ${year}`}`;
}

/** "Today", "Tomorrow", "Yesterday", or "Tue 9 Dec" (with the year when it is another one). */
export function dayLabel(date: IsoDate, today = localToday()): string {
  const days = daysBetween(today, date);
  const near = { '-1': 'Yesterday', '0': 'Today', '1': 'Tomorrow' }[String(days)];
  if (near) return near;
  const year = date.slice(0, 4);
  return `${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]} ${formatShortDate(date)}${year === today.slice(0, 4) ? '' : ` ${year}`}`;
}

/** The months that a list covers: "Sep – Dec", or "Dec" when there is only one. */
export function monthSpan(dates: IsoDate[]): string | undefined {
  if (dates.length === 0) return undefined;
  const sorted = [...dates].sort();
  const short = (date: IsoDate) => formatShortDate(date).split(' ')[1];
  const [first, last] = [sorted[0], sorted[sorted.length - 1]];
  return first.slice(0, 7) === last.slice(0, 7) ? short(first) : `${short(first)} – ${short(last)}`;
}

/** "6 days late", or nothing when the date is today or later. */
export function lateText(date: IsoDate, today = localToday()): string | undefined {
  const days = daysBetween(date, today);
  return days > 0 ? `${plural(days, 'day')} late` : undefined;
}
