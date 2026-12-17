import type { ReactNode } from 'react';
import styles from './Badge.module.css';

/**
 * One meaning per colour, in every module:
 * - neutral (grey): not started, or closed without a sale (Draft, Cancelled, Expired)
 * - info (blue): under way (Interested, Sent, Vehicle allocated, Partially paid, On leave)
 * - success (green): done or ready (Paid, Delivered, Available, Present)
 * - warning (amber): needs someone now (Today, Awaiting inspection, Unpaid, Low stock, Absent)
 * - danger (red): late, wrong or lost only (Overdue, Inspection failed, Lost)
 *
 * In a table, grey, blue and green are a small dot and a word; amber and red keep the filled badge, so they stand out.
 */
export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
}

export function Badge({ tone = 'neutral', children }: BadgeProps) {
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>{children}</span>
  );
}
