const numberFormatter = new Intl.NumberFormat('en-IN');

/**
 * Formats rupees using Indian units: ₹5.62 Cr, ₹48.30 L, ₹85,000.
 * Implemented by hand (not Intl compact notation) so server and browser
 * render identical strings and hydration never mismatches.
 */
export function formatInr(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(2)} L`;
  return `${sign}₹${numberFormatter.format(abs)}`;
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-05" → "5 Dec 2026". Parsed by hand so no time zone can shift the day. */
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** "18:30" → "6:30 pm" */
export function formatTime(time: string): string {
  const [hours, minutes] = time.split(':').map(Number);
  const suffix = hours >= 12 ? 'pm' : 'am';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

/** "2026-12-05" → "5 Dec" */
export function formatShortDate(isoDate: string): string {
  return formatDate(isoDate).replace(/ \d{4}$/, '');
}

/** "1 Dec – 8 Dec 2026", or "1 Nov 2026 – 8 Dec 2027" across years. */
export function formatDateRange(from: string, to: string): string {
  if (from === to) return formatDate(from);
  return from.slice(0, 4) === to.slice(0, 4) ? `${formatShortDate(from)} – ${formatDate(to)}` : `${formatDate(from)} – ${formatDate(to)}`;
}

/** "1 invoice", "3 invoices": a count with the right word. */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}
