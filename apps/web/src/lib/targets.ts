import type { MonthTarget, MonthTargets } from '@erp/shared-types';

/** The month's targets come from GET /api/dashboard/targets; these are only its wording. */

const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortMonth = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });

/** "2026-12" → "December 2026". */
export const formatMonth = (month: string) => monthName.format(new Date(`${month}-01T00:00:00Z`));
/** "2026-12" → "Dec". */
export const formatShortMonth = (month: string) => shortMonth.format(new Date(`${month}-01T00:00:00Z`));

/** Where a target should be by today: the mark on every meter. */
export interface Pace {
  percent: number;
  label: string;
}

export function paceOf(month: MonthTargets): Pace {
  return { percent: month.pacePercent, label: `Pro-rata target to ${month.day} ${formatShortMonth(month.month)}` };
}

/** A target's name, saying so when its figure is a fixed sample. */
export const targetLabel = (target: Pick<MonthTarget, 'label' | 'sample'>) => (target.sample ? `${target.label} (sample)` : target.label);
