import type { DateRange } from '@erp/shared-types';
import type { Schema } from '../../common/validation/schema';
import { ValidationException } from '../../common/validation/validation.exception';
import { validate } from '../../common/validation/schema';
import { monthToDate } from '../../common/dates';

export type DateRangeQuery = Partial<DateRange>;

export const dateRangeQuerySchema: Schema<DateRangeQuery> = {
  from: { type: 'string', format: 'date', label: 'From date', optional: true },
  to: { type: 'string', format: 'date', label: 'To date', optional: true },
};

/**
 * Validates ?from=&to= and fills in defaults: a missing "from" is the 1st of the month of "to",
 * a missing "to" is today. "from" must not be after "to".
 */
export function parseDateRange(query: unknown, today: string): DateRange {
  const { from, to } = validate(dateRangeQuerySchema, query ?? {}, 'create');
  const end = to ?? today;
  const range = { from: from ?? monthToDate(end).from, to: end };
  if (range.from > range.to) throw ValidationException.forField('from', 'From date must be on or before the to date');
  return range;
}

/** The longest period the daily activity chart covers. */
export const MAX_ACTIVITY_DAYS = 366;

/** parseDateRange, limited to MAX_ACTIVITY_DAYS days (one entry per day is returned). */
export function parseActivityRange(query: unknown, today: string): DateRange {
  const range = parseDateRange(query, today);
  const days = (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 + 1;
  if (days > MAX_ACTIVITY_DAYS) throw ValidationException.forField('from', 'Choose a period of a year or less');
  return range;
}
