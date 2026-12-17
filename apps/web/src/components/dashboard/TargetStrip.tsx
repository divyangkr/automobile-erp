'use client';

import { useState } from 'react';
import type { MonthTarget, MonthTargets, TargetStatus } from '@erp/shared-types';
import { TargetMeter } from '@/components/charts/TargetMeter';
import { SERIES, STATUS, TRACK } from '@/components/charts/palette';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { formatInr, formatNumber, plural } from '@/lib/format';
import { usePhone } from '@/lib/hooks/usePhone';
import { formatMonth, paceOf, targetLabel } from '@/lib/targets';
import styles from './TargetStrip.module.css';

const ORDER: { status: TargetStatus; label: string; colour: string }[] = [
  { status: 'behind', label: 'Behind', colour: STATUS.warning },
  { status: 'on_track', label: 'On track', colour: SERIES[0] },
  { status: 'ahead', label: 'Ahead', colour: STATUS.good },
];

/** How many targets the preview shows (behind first) before "See all": fewer on phones. */
const GLIMPSE = 6;
const GLIMPSE_PHONE = 3;

const RANK: Record<TargetStatus, number> = { behind: 0, on_track: 1, ahead: 2 };

/** Where a target stands against the share of the month gone, in percentage points. */
function paceNote(percent: number, pacePercent: number): string {
  const gap = percent - pacePercent;
  if (gap < 0) return `${percent}% · ${plural(-gap, 'pt')} behind pace`;
  if (gap > 0) return `${percent}% · ${plural(gap, 'pt')} ahead of pace`;
  return `${percent}% · on pace`;
}

/** A glimpse of the month's targets: counts by status, then the targets (behind first), with all of them one click away. */
export function TargetStrip({ month }: { month: MonthTargets }) {
  const { targets, pacePercent } = month;
  const pace = paceOf(month);
  const [open, setOpen] = useState(false);
  const phone = usePhone();
  const sorted = [...targets].sort((x, y) => RANK[x.status] - RANK[y.status]);
  const shown = sorted.slice(0, phone ? GLIMPSE_PHONE : GLIMPSE);
  const show = (t: MonthTarget, n: number) => (t.kind === 'money' ? formatInr(n) : formatNumber(n));
  const colourOf = (status: TargetStatus) => ORDER.find((o) => o.status === status)!.colour;
  const seeAll = (
    <button type="button" className={styles.all} onClick={() => setOpen(true)}>
      See all {targets.length} →
    </button>
  );

  return (
    <Card title="Targets" tag={formatMonth(month.month)} actions={seeAll}>
      <div className={styles.body}>
        <ul className={styles.counts}>
          {ORDER.map((o) => (
            <li key={o.status} className={styles.count} style={{ borderLeftColor: o.colour }}>
              <strong>{targets.filter((t) => t.status === o.status).length}</strong>
              <span>{o.label}</span>
            </li>
          ))}
        </ul>
        <div className={styles.glimpse}>
          <ul className={styles.list} aria-label="Targets">
            {shown.map((t) => {
              const percent = t.target > 0 ? Math.round((t.actual / t.target) * 100) : 0;
              const colour = colourOf(t.status);
              return (
                <li key={t.id} className={styles.item}>
                  <div className={styles.row}>
                    <span className={styles.name}>{targetLabel(t)}</span>
                    <span className={styles.status}>
                      <span className={styles.dot} style={{ background: colour }} aria-hidden="true" />
                      {ORDER.find((o) => o.status === t.status)!.label}
                    </span>
                  </div>
                  <p className={styles.figure}>
                    <strong>{show(t, t.actual)}</strong> of {show(t, t.target)}
                    {t.unit ? ` ${t.unit}` : ''}
                  </p>
                  <span className={styles.bar} style={{ background: TRACK }} role="img" aria-label={`${percent}% of target, ${pacePercent}% expected by today`}>
                    <span className={styles.fill} style={{ width: `${Math.min(percent, 100)}%`, background: colour }} />
                    <span className={styles.pace} style={{ left: `${pacePercent}%` }} />
                  </span>
                  <span className={styles.gap}>{paceNote(percent, pacePercent)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      {open && (
        <Modal title="Targets" description={formatMonth(month.month)} size="lg" onClose={() => setOpen(false)}>
          <div className={styles.grid}>
            {targets.map((t) => (
              <TargetMeter key={t.id} label={targetLabel(t)} actual={t.actual} target={t.target} kind={t.kind} unit={t.unit} status={t.status} pace={pace} />
            ))}
          </div>
        </Modal>
      )}
    </Card>
  );
}
