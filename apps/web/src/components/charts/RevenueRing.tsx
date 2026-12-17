'use client';

import type { TargetStatus } from '@erp/shared-types';
import { Badge } from '@/components/ui/Badge';
import { formatInr } from '@/lib/format';
import type { Pace } from '@/lib/targets';
import { NEUTRAL, SERIES } from './palette';
import { TARGET_STATUS } from './TargetMeter';
import { TipBody, useChartTooltip } from './Tooltip';
import charts from './Charts.module.css';
import styles from './Graphics.module.css';

export interface RevenuePart {
  key: string;
  label: string;
  value: number;
}

interface RevenueRingProps {
  parts: RevenuePart[];
  /** The month's revenue target, drawn as a thin outer ring with a mark where the pace should be by today. */
  target: number;
  status: TargetStatus;
  pace: Pace;
}

const PROGRESS = '#344054';

/** Revenue by source as a ring (total in the middle), with progress towards the month's target around it. */
export function RevenueRing({ parts, target, status, pace }: RevenueRingProps) {
  const tip = useChartTooltip();
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const reached = target > 0 ? Math.round((total / target) * 100) : 0;
  const drawn = parts
    .map((p, i) => ({ ...p, colour: SERIES[i], share: total > 0 ? (p.value / total) * 100 : 0 }))
    .map((p, i, all) => ({ ...p, start: all.slice(0, i).reduce((sum, q) => sum + q.share, 0) }))
    .filter((p) => p.value > 0);
  const gap = drawn.length > 1 ? 0.8 : 0;
  const paceAngle = (pace.percent / 100) * 360;
  const progressTip = (
    <TipBody
      title="Monthly target"
      lines={[
        { label: 'Earned', value: `${formatInr(total)} · ${reached}%`, colour: PROGRESS },
        { label: pace.label, value: `${formatInr(Math.round((target * pace.percent) / 100))} · ${pace.percent}%` },
      ]}
    />
  );

  return (
    <div className={styles.revenueRing} ref={tip.ref}>
      <svg
        viewBox="0 0 160 160"
        role="img"
        aria-label={`Revenue ${formatInr(total)}: ${drawn.map((p) => `${p.label} ${formatInr(p.value)}`).join(', ')}. ${reached}% of the ${formatInr(target)} target; ${pace.label}: ${pace.percent}%.`}
      >
        <g transform="rotate(-90 80 80)">
          <circle cx="80" cy="80" r="74" fill="none" stroke={NEUTRAL} strokeWidth="5" {...tip.bind(progressTip)} />
          {reached > 0 && (
            <circle
              cx="80"
              cy="80"
              r="74"
              fill="none"
              stroke={PROGRESS}
              strokeWidth="5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${Math.min(reached, 100)} 200`}
              {...tip.bind(progressTip)}
            />
          )}
          {drawn.map((p) => (
            <circle
              key={p.key}
              cx="80"
              cy="80"
              r="54"
              fill="none"
              stroke={p.colour}
              strokeWidth="18"
              pathLength={100}
              strokeDasharray={`${Math.max(p.share - gap, 0.4)} 200`}
              strokeDashoffset={-p.start}
              {...tip.bind(<TipBody lines={[{ label: p.label, value: `${formatInr(p.value)} · ${Math.round(p.share)}%`, colour: p.colour }]} />)}
            />
          ))}
        </g>
        {/* Where the month's pace says we should be by today. */}
        <line x1="80" x2="80" y1="0" y2="12" stroke="#101828" strokeWidth="2" strokeLinecap="round" transform={`rotate(${paceAngle} 80 80)`} pointerEvents="none" />
        <text x="80" y="80" textAnchor="middle" className={styles.revenueTotal}>
          {formatInr(total)}
        </text>
        <text x="80" y="98" textAnchor="middle" className={styles.ringNote}>
          of {formatInr(target)}
        </text>
      </svg>
      <div className={styles.revenueSide}>
        <ul className={styles.revenueRows}>
          {drawn.map((p) => (
            <li key={p.key}>
              <span className={charts.key} style={{ background: p.colour }} aria-hidden="true" />
              <span className={styles.revenueLabel}>{p.label}</span>
              <strong>{formatInr(p.value)}</strong>
              <span className={styles.revenueShare}>{Math.round(p.share)}%</span>
            </li>
          ))}
        </ul>
        <div className={styles.revenueTarget}>
          <div>
            <p>
              <strong>{reached}%</strong> of target
            </p>
            <p className={styles.revenueExpected}>
              <span className={styles.paceKey} aria-hidden="true" /> {pace.percent}% expected by today
            </p>
          </div>
          <Badge tone={TARGET_STATUS[status].tone}>{TARGET_STATUS[status].label}</Badge>
        </div>
      </div>
      {tip.node}
    </div>
  );
}
