'use client';

import type { TasksSummary } from '@erp/shared-types';
import { daysBetween } from '@/lib/dashboard/date-range';
import { formatNumber, plural } from '@/lib/format';
import { NEUTRAL, STATUS } from './palette';
import { SegmentedBar } from './SegmentedBar';
import { TipBody, useChartTooltip } from './Tooltip';
import charts from './Charts.module.css';
import styles from './Graphics.module.css';

/** Late is red (lighter when only just late), today is amber, the rest is grey: the same meanings as the badges. */
const GROUPS = [
  { key: 'very', label: 'over 3 days late', colour: STATUS.critical, test: (d: number) => d >= 4 },
  { key: 'late', label: 'up to 3 days late', colour: '#f4a3a3', test: (d: number) => d >= 1 && d <= 3 },
  { key: 'today', label: 'due today', colour: STATUS.warning, test: (d: number) => d === 0 },
  { key: 'later', label: 'coming up', colour: NEUTRAL, test: (d: number) => d < 0 },
];

/** Task health: the overdue share of open tasks as a ring, coloured by how late they are. */
export function TaskRing({ summary }: { summary: TasksSummary }) {
  const tip = useChartTooltip();
  const days = summary.tasks.map((t) => daysBetween(t.dueOn, summary.today));
  const longest = Math.max(...days, 0);
  const counts = GROUPS.map((g) => days.filter(g.test).length);
  const total = Math.max(days.length, 1);
  const parts = GROUPS.map((g, i) => ({
    ...g,
    count: counts[i],
    share: (counts[i] / total) * 100,
    start: (counts.slice(0, i).reduce((sum, n) => sum + n, 0) / total) * 100,
  }));
  const drawn = parts.filter((p) => p.count > 0);
  const gap = drawn.length > 1 ? 0.8 : 0;

  return (
    <div className={styles.ring} ref={tip.ref}>
      <svg
        viewBox="0 0 120 120"
        role="img"
        aria-label={`${summary.overdue} of ${summary.total} open tasks overdue: ${parts.map((p) => `${p.count} ${p.label}`).join(', ')}`}
      >
        <g transform="rotate(-90 60 60)">
          {drawn.map((p) => (
            <circle
              key={p.key}
              cx="60"
              cy="60"
              r="49"
              fill="none"
              stroke={p.colour}
              strokeWidth="14"
              pathLength={100}
              strokeDasharray={`${p.share - gap} 200`}
              strokeDashoffset={-p.start}
              {...tip.bind(<TipBody lines={[{ label: p.label, value: `${plural(p.count, 'task')} · ${Math.round(p.share)}%`, colour: p.colour }]} />)}
            />
          ))}
        </g>
        <text x="60" y="64" textAnchor="middle" className={styles.ringValue}>
          {formatNumber(summary.overdue)}
        </text>
        <text x="60" y="80" textAnchor="middle" className={styles.ringNote}>
          of {formatNumber(summary.total)} late
        </text>
      </svg>
      <div>
        <ul className={`${charts.legend} ${styles.column}`}>
          {parts.map((p) => (
            <li key={p.key}>
              <span className={charts.key} style={{ background: p.colour }} aria-hidden="true" />
              <strong>{p.count}</strong> {p.label}
            </li>
          ))}
        </ul>
        <p className={styles.ringOldest}>{longest > 0 ? `Longest wait: ${plural(longest, 'day')} late` : 'Nothing is late'}</p>
      </div>
      {tip.node}
    </div>
  );
}

/** Phones: the same groups as one thin bar, so the tasks themselves start higher up. */
export function TaskBar({ summary }: { summary: TasksSummary }) {
  const days = summary.tasks.map((t) => daysBetween(t.dueOn, summary.today));
  return (
    <SegmentedBar passive label="Open tasks" segments={GROUPS.map((g) => ({ key: g.key, label: g.label, value: days.filter(g.test).length, colour: g.colour }))} />
  );
}
