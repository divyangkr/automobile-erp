'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import type { ActivitySeries, ActivitySummary, TasksSummary } from '@erp/shared-types';
import { formatInr, formatNumber, formatShortDate } from '@/lib/format';
import { usePhone } from '@/lib/hooks/usePhone';
import { inkOn, SERIES, STATUS } from './palette';
import { TipBody, useChartTooltip, type TipLine } from './Tooltip';
import charts from './Charts.module.css';
import styles from './Graphics.module.css';

type Lane = Exclude<ActivitySeries, 'collected'> | 'missed';

const LANES: { key: Lane; label: string; colour: string }[] = [
  { key: 'enquiries', label: 'Enquiries', colour: SERIES[0] },
  { key: 'bookings', label: 'Bookings', colour: SERIES[1] },
  { key: 'deliveries', label: 'Deliveries', colour: SERIES[2] },
  { key: 'missed', label: 'Overdue tasks', colour: STATUS.critical },
];

/** A cell's fill: the lane's colour, lighter for fewer (a single hue from light to full). */
function heat(colour: string, share: number): { background: string; color: string } {
  const strength = Math.round(28 + 72 * share);
  return { background: `color-mix(in srgb, ${colour} ${strength}%, #ffffff)`, color: strength >= 70 ? inkOn(colour) : '#101828' };
}

interface Column {
  label: string;
  short: string;
  values: Partial<Record<Lane | 'collected', number>>;
}

/**
 * What happened, day by day, as a heatmap: a row each for enquiries, bookings and deliveries, plus the days on which a
 * task that is still open was due. Each cell shows the count, tinted by how busy the day was for that row. One column per day; per week when the period is longer than about two months, and a few days each on phones.
 */
interface DayStripProps {
  data: ActivitySummary;
  tasks?: TasksSummary;
  /** Show only this many days, ending today (or the period's last day if that is earlier). */
  lastDays?: number;
  /** The date "today" for lastDays. */
  today?: string;
}

export function DayStrip({ data, tasks, lastDays, today }: DayStripProps) {
  const tip = useChartTooltip();
  const cells = useRef<(HTMLDivElement | null)[]>([]);
  const [active, setActive] = useState<number>();

  const missed = new Map<string, number>();
  for (const t of tasks?.tasks ?? []) if (t.urgency === 'overdue') missed.set(t.dueOn, (missed.get(t.dueOn) ?? 0) + 1);

  const days = lastDays ? data.days.filter((d) => !today || d.date <= today).slice(-lastDays) : data.days;

  const phone = usePhone();
  // Phones: up to eight columns, each a few days, so the whole period fits the screen.
  const step = phone ? Math.ceil(days.length / 8) : days.length > 62 ? 7 : 1;
  const spanLabel = (i: number) => {
    const first = formatShortDate(days[i].date);
    if (step === 1) return first;
    if (step === 7 && !phone) return `Week of ${first}`;
    const last = formatShortDate(days[Math.min(i + step, days.length) - 1].date);
    return first === last ? first : `${first} – ${last}`;
  };
  const cols: Column[] = [];
  days.forEach((day, i) => {
    if (i % step === 0) cols.push({ label: spanLabel(i), short: formatShortDate(day.date), values: {} });
    const { values } = cols[cols.length - 1];
    for (const key of data.series) values[key] = (values[key] ?? 0) + (day[key] ?? 0);
    if (tasks) values.missed = (values.missed ?? 0) + (missed.get(day.date) ?? 0);
  });
  const lanes = LANES.filter((l) => (l.key === 'missed' ? tasks !== undefined : data.series.includes(l.key)));
  const hasCollected = data.series.includes('collected');
  const totalOf = (lane: Lane) => cols.reduce((sum, c) => sum + (c.values[lane] ?? 0), 0);
  const maxOf = (lane: Lane) => Math.max(1, ...cols.map((c) => c.values[lane] ?? 0));

  const lines = (c: Column): TipLine[] => [
    ...lanes.map((l) => ({ label: l.label, value: formatNumber(c.values[l.key] ?? 0), colour: l.colour })),
    ...(hasCollected ? [{ label: 'Collected', value: formatInr(c.values.collected ?? 0) }] : []),
  ];
  const open = (i: number) => {
    const cell = cells.current[i];
    if (!cell) return;
    setActive(i);
    tip.show(cell, <TipBody title={cols[i].label} lines={lines(cols[i])} />);
  };
  const close = () => {
    setActive(undefined);
    tip.hide();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = e.key === 'ArrowRight' ? (active ?? -1) + 1 : (active ?? cols.length) - 1;
    const i = Math.min(Math.max(next, 0), cols.length - 1);
    cells.current[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    open(i);
  };
  const labelEvery = Math.ceil(cols.length / (phone ? 4 : 8));

  return (
    <div className={styles.strip} ref={tip.ref}>
      <div className={styles.laneLabels} aria-hidden="true">
        {lanes.map((l) => (
          <span key={l.key}>{l.label}</span>
        ))}
      </div>
      <div
        className={styles.stripDays}
        tabIndex={0}
        role="group"
        aria-label="Activity by day. Use the arrow keys to read each day."
        onKeyDown={onKey}
        onBlur={close}
        onMouseLeave={close}
      >
        {cols.map((c, i) => (
          <div
            key={c.label}
            ref={(el) => {
              cells.current[i] = el;
            }}
            className={`${styles.day} ${active === i ? styles.dayActive : ''}`}
            onMouseEnter={() => open(i)}
            onClick={() => open(i)}
          >
            {lanes.map((l) => {
              const n = c.values[l.key] ?? 0;
              return (
                <span key={l.key} className={styles.cell}>
                  {n > 0 ? (
                    <span className={styles.heat} style={heat(l.colour, n / maxOf(l.key))}>
                      {formatNumber(n)}
                    </span>
                  ) : (
                    <span className={styles.heatEmpty} />
                  )}
                </span>
              );
            })}
            <span className={styles.dayLabel}>{i % labelEvery === 0 ? c.short : ''}</span>
          </div>
        ))}
      </div>
      <div className={styles.laneTotals} aria-hidden="true">
        {lanes.map((l) => (
          <span key={l.key}>{formatNumber(totalOf(l.key))}</span>
        ))}
        <span className={styles.totalLabel}>Total</span>
      </div>
      {tip.node}
      <div className={charts.visuallyHidden}>
        <table>
          <caption>Activity by {step === 1 ? 'day' : step === 7 ? 'week' : `${step} days`}</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              {lanes.map((l) => (
                <th key={l.key} scope="col">
                  {l.label}
                </th>
              ))}
              {hasCollected && <th scope="col">Collected</th>}
            </tr>
          </thead>
          <tbody>
            {cols.map((c) => (
              <tr key={c.label}>
                <th scope="row">{c.label}</th>
                {lanes.map((l) => (
                  <td key={l.key}>{formatNumber(c.values[l.key] ?? 0)}</td>
                ))}
                {hasCollected && <td>{formatInr(c.values.collected ?? 0)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
