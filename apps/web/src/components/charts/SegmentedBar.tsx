'use client';

import Link from 'next/link';
import { formatNumber } from '@/lib/format';
import { inkOn } from './palette';
import { TipBody, useChartTooltip } from './Tooltip';
import styles from './Charts.module.css';

export interface Segment {
  key: string;
  label: string;
  value: number;
  colour: string;
  /** Shown instead of the plain number, e.g. "₹4.2 L". */
  display?: string;
  /** Legend entry links here (only when the bar is not inside a link). */
  href?: string;
}

interface SegmentedBarProps {
  /** What the bar shows, read out by screen readers with each part. */
  label: string;
  segments: Segment[];
  /** thin: 8px meter, no text. tall: 28px with each share printed where it fits. */
  size?: 'thin' | 'tall';
  /** Legend under the bar (default true). */
  legend?: boolean;
  /** Inside a link (a summary card): hover only, no focus stops or links of its own. */
  passive?: boolean;
}

/** Parts of a whole as one bar: stock mix, collected vs due, overdue vs on track. */
export function SegmentedBar({ label, segments, size = 'thin', legend = true, passive = false }: SegmentedBarProps) {
  const tip = useChartTooltip();
  const total = segments.reduce((sum, s) => sum + Math.max(s.value, 0), 0);
  const shown = segments.filter((s) => s.value > 0);
  const text = (s: Segment) => s.display ?? formatNumber(s.value);
  const share = (s: Segment) => (total > 0 ? Math.round((s.value / total) * 100) : 0);
  const summary = `${label}: ${segments.map((s) => `${text(s)} ${s.label}`).join(', ')}`;

  return (
    <div className={styles.segmented} ref={tip.ref}>
      <div className={`${styles.bar} ${size === 'tall' ? styles.tall : styles.thin}`} role="img" aria-label={summary}>
        {total === 0 && <span className={styles.empty} />}
        {shown.map((s) => (
          <span
            key={s.key}
            className={styles.segment}
            style={{ flexGrow: s.value, background: s.colour, color: inkOn(s.colour) }}
            tabIndex={passive ? undefined : 0}
            aria-label={passive ? undefined : `${s.label}: ${text(s)}`}
            {...tip.bind(<TipBody lines={[{ label: s.label, value: `${text(s)} · ${share(s)}%`, colour: s.colour }]} />)}
          >
            {size === 'tall' && share(s) >= 12 ? `${share(s)}%` : null}
          </span>
        ))}
      </div>
      {legend && (
        <ul className={styles.legend} aria-hidden={passive || undefined}>
          {segments.map((s) => {
            const body = (
              <>
                <span className={styles.key} style={{ background: s.colour }} aria-hidden="true" />
                <strong>{text(s)}</strong> {s.label}
              </>
            );
            return (
              <li key={s.key}>
                {s.href && !passive ? (
                  <Link href={s.href} className={styles.legendLink}>
                    {body}
                  </Link>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      )}
      {tip.node}
    </div>
  );
}
