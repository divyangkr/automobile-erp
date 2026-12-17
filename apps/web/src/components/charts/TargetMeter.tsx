'use client';

import type { TargetStatus } from '@erp/shared-types';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { DepartmentTag } from '@/components/ui/DepartmentTag';
import { DEPARTMENTS, type Department } from '@/lib/departments';
import { formatInr, formatNumber } from '@/lib/format';
import type { Pace } from '@/lib/targets';
import { TRACK } from './palette';
import styles from './TargetMeter.module.css';

export const TARGET_STATUS: Record<TargetStatus, { label: string; tone: BadgeTone }> = {
  ahead: { label: 'Ahead', tone: 'success' },
  on_track: { label: 'On track', tone: 'info' },
  behind: { label: 'Behind', tone: 'warning' },
};

interface TargetMeterProps {
  label: string;
  actual: number;
  target: number;
  kind: 'money' | 'count';
  unit?: string;
  status: TargetStatus;
  pace: Pace;
  /** Colours the fill and shows the department's name; without it the fill is dark grey (e.g. a total). */
  department?: Department;
  /** Larger figure, for a headline total. */
  large?: boolean;
  /** Only the bar and the status line: inside a card that already shows the label and figure. */
  bare?: boolean;
}

/**
 * Progress against a target: the figure and the target, a bar filled to the share reached with a mark where the
 * month's pace should be by today, and a status. The fill takes the department's colour.
 */
export function TargetMeter({ label, actual, target, kind, unit, status, pace, department, large = false, bare = false }: TargetMeterProps) {
  const show = (n: number) => (kind === 'money' ? formatInr(n) : formatNumber(n));
  const percent = target > 0 ? Math.round((actual / target) * 100) : 0;
  const colour = department ? DEPARTMENTS[department].colour : '#475467';
  const of = `${show(actual)} of ${show(target)}${unit ? ` ${unit}` : ''}`;
  return (
    <div className={`${styles.meter} ${large ? styles.large : ''}`}>
      {!bare && (
        <>
          <div className={styles.head}>
            <span className={styles.label}>{label}</span>
            {department && <DepartmentTag department={department} />}
          </div>
          <p className={styles.figures}>
            <strong>{show(actual)}</strong> <span>of {show(target)}{unit ? ` ${unit}` : ''}</span>
          </p>
        </>
      )}
      <div className={styles.track} style={{ background: TRACK }} role="img" aria-label={`${label}: ${of}, ${percent}% of target. ${pace.label}: ${pace.percent}%.`}>
        <span className={styles.fill} style={{ width: `${Math.min(percent, 100)}%`, background: colour }} />
        <span className={styles.pace} style={{ left: `${pace.percent}%` }} title={`${pace.label}: ${pace.percent}%`} />
      </div>
      <div className={styles.foot}>
        <span>{percent}% of target</span>
        <Badge tone={TARGET_STATUS[status].tone}>{TARGET_STATUS[status].label}</Badge>
      </div>
    </div>
  );
}
