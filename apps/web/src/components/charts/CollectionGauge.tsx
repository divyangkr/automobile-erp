'use client';

import { formatInr } from '@/lib/format';
import { SERIES, TRACK } from './palette';
import { TipBody, useChartTooltip } from './Tooltip';
import charts from './Charts.module.css';
import styles from './Graphics.module.css';

const ARC = 'M12 60A48 48 0 0 1 108 60';

interface CollectionGaugeProps {
  received: number;
  total: number;
  size?: 'sm' | 'lg';
  empty?: string;
}

/** A speedometer for money: how much of `total` has been collected. */
export function CollectionGauge({ received, total, size = 'sm', empty = 'Nothing invoiced yet' }: CollectionGaugeProps) {
  const tip = useChartTooltip();
  const due = Math.max(total - received, 0);
  const share = total > 0 ? Math.min(received / total, 1) : 0;
  // A part-paid amount never reads as 100%.
  const percent = share < 1 ? Math.min(Math.round(share * 100), 99) : 100;
  const collectedTip = <TipBody lines={[{ label: 'Collected', value: `${formatInr(received)} · ${percent}%`, colour: SERIES[0] }]} />;
  const dueTip = <TipBody lines={[{ label: 'Outstanding', value: `${formatInr(due)} · ${100 - percent}%`, colour: TRACK }]} />;

  return (
    <div className={`${styles.gauge} ${size === 'lg' ? styles.gaugeLg : ''}`} ref={tip.ref}>
      <svg
        viewBox="0 0 120 70"
        role="img"
        aria-label={total > 0 ? `${formatInr(received)} collected of ${formatInr(total)}, ${formatInr(due)} outstanding` : empty}
      >
        <path d={ARC} className={styles.gaugeArc} stroke={total > 0 ? TRACK : '#e4e7ec'} {...(total > 0 ? tip.bind(dueTip) : {})} />
        {share > 0 && (
          <path d={ARC} className={styles.gaugeArc} stroke={SERIES[0]} pathLength={100} strokeDasharray={`${share * 100} 200`} {...tip.bind(collectedTip)} />
        )}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <line key={t} x1="23" x2="27" y1="60" y2="60" stroke="#98a2b3" strokeWidth="1.4" strokeLinecap="round" transform={`rotate(${t * 180} 60 60)`} />
        ))}
        <path d="M30 60L60 57.4V62.6Z" fill="#344054" transform={`rotate(${share * 180} 60 60)`} pointerEvents="none" />
        <circle cx="60" cy="60" r="5" fill="#344054" />
        <circle cx="60" cy="60" r="1.8" fill="#ffffff" />
      </svg>
      {total > 0 ? (
        <ul className={`${charts.legend} ${styles.column}`}>
          <li>
            <span className={charts.key} style={{ background: SERIES[0] }} aria-hidden="true" />
            <strong>{size === 'lg' ? `${formatInr(received)} (${percent}%)` : `${percent}%`}</strong> collected
          </li>
          <li>
            <span className={charts.key} style={{ background: TRACK }} aria-hidden="true" />
            <strong>{formatInr(due)}</strong> outstanding
          </li>
        </ul>
      ) : (
        <p className={styles.wait}>{empty}</p>
      )}
      {tip.node}
    </div>
  );
}
