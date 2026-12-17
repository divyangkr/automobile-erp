'use client';

import Link from 'next/link';
import { formatNumber } from '@/lib/format';
import { SERIES } from './palette';
import { TipBody, useChartTooltip } from './Tooltip';
import styles from './Charts.module.css';

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** Shown instead of the plain number. */
  display?: string;
  /** Fill; defaults to the first series colour. */
  colour?: string;
  href?: string;
  /** Extra line in the tooltip, e.g. "Longest wait 12 days". */
  detail?: string;
}

/** Horizontal bars with the value at the end: pipeline stages, task ages, expenses by category. */
export function BarList({ label, rows, max }: { label: string; rows: BarRow[]; max?: number }) {
  const tip = useChartTooltip();
  const top = Math.max(max ?? 0, ...rows.map((r) => r.value), 1);

  return (
    <div className={styles.barListWrap} ref={tip.ref}>
      <ul className={styles.barList} aria-label={label}>
        {rows.map((row) => {
          const colour = row.colour ?? SERIES[0];
          const value = row.display ?? formatNumber(row.value);
          const tipContent = <TipBody title={row.label} lines={[{ label: row.detail ?? 'Total', value, colour }]} />;
          const body = (
            <>
              <span className={styles.barLabel}>{row.label}</span>
              <span className={styles.barTrack} aria-hidden="true">
                {row.value > 0 && <span className={styles.barFill} style={{ width: `${(row.value / top) * 100}%`, background: colour }} />}
              </span>
              <span className={styles.barValue}>{value}</span>
            </>
          );
          return (
            <li key={row.key}>
              {row.href ? (
                <Link href={row.href} className={`${styles.barRow} ${styles.barRowLink}`} {...tip.bind(tipContent)}>
                  {body}
                </Link>
              ) : (
                <div className={styles.barRow} onMouseEnter={tip.bind(tipContent).onMouseEnter} onMouseLeave={tip.hide}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {tip.node}
    </div>
  );
}
