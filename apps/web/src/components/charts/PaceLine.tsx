'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { formatInr } from '@/lib/format';
import { SERIES, STATUS } from './palette';
import { TipBody, useChartTooltip } from './Tooltip';
import charts from './Charts.module.css';
import styles from './Graphics.module.css';

interface PaceLineProps {
  /** Revenue to date at the end of each day of the month so far (day 1 first); the last entry is today. */
  toDate: number[];
  target: number;
  daysInMonth: number;
  /** Short month name for the axis, e.g. "Dec". */
  month: string;
}

const ACTUAL = SERIES[0];
/** The month's target: the strongest line on the chart. */
const TARGET = '#101828';
/** The least height of the chart; it grows to fill the card. */
const MIN_HEIGHT = 190;
const PAD = { top: 12, right: 12, bottom: 24, left: 52 };

/** Revenue so far against the target's straight-line pace, with where the month ends at the current rate. */
export function PaceLine({ toDate, target, daysInMonth, month }: PaceLineProps) {
  const tip = useChartTooltip();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: MIN_HEIGHT });
  const { width } = size;
  const chartHeight = Math.max(size.height, MIN_HEIGHT);
  const [hover, setHover] = useState<number>();
  const fillId = useId();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const today = toDate.length;
  const actual = toDate[today - 1] ?? 0;
  const pace = (day: number) => Math.round((target * day) / daysInMonth);
  const rate = today > 0 ? actual / today : 0;
  const projected = Math.round(rate * daysInMonth);
  const gap = actual - pace(today);
  // Forecast against the target at month end: a shortfall (amber) or an overshoot (green).
  const endGap = projected - target;
  const gapColour = endGap < 0 ? STATUS.warning : STATUS.good;

  // Headroom above the target line for its label.
  const top = Math.max(target, projected) * 1.15 || 1;
  const plotW = Math.max(width - PAD.left - PAD.right, 1);
  const plotH = chartHeight - PAD.top - PAD.bottom;
  const x = (day: number) => PAD.left + (day / daysInMonth) * plotW;
  const y = (value: number) => PAD.top + plotH - (value / top) * plotH;
  // The forecast's two-line label: above the rising line when it fits under the target, otherwise below.
  const labelY = endGap < 0 && y(projected) - y(target) > 48 ? y(projected) - 24 : y(Math.min(projected, target)) + 18;
  const path = (points: [number, number][]) => points.map(([d, v], i) => `${i ? 'L' : 'M'}${x(d).toFixed(1)} ${y(v).toFixed(1)}`).join('');

  const actualPath = path([[0, 0], ...toDate.map((v, i): [number, number] => [i + 1, v])]);
  const areaPath = `${actualPath}L${x(today).toFixed(1)} ${y(0).toFixed(1)}L${x(0).toFixed(1)} ${y(0).toFixed(1)}Z`;
  const projectionPath = path([[today, actual], [daysInMonth, projected]]);
  const ticks = [0, Math.round(target / 2)];
  const dayTicks = [1, today, 15, 22, daysInMonth].filter((d, i, all) => all.indexOf(d) === i && (d === today || Math.abs(d - today) > 3));

  const dayTip = (day: number) => {
    const lines = [
      day <= today
        ? { label: 'Revenue MTD', value: formatInr(toDate[day - 1]), colour: ACTUAL }
        : { label: 'Run-rate forecast', value: formatInr(Math.round(rate * day)), colour: ACTUAL },
      { label: 'Plan', value: formatInr(pace(day)) },
    ];
    return <TipBody title={`${day} ${month}${day === today ? ' · today' : ''}`} lines={lines} />;
  };

  return (
    <div className={styles.pace}>
      <dl className={styles.paceFigures}>
        <div>
          <dt>Revenue MTD</dt>
          <dd>{formatInr(actual)}</dd>
        </div>
        <div>
          <dt>Variance to plan</dt>
          <dd className={gap >= 0 ? styles.paceAhead : styles.paceBehind}>
            {gap >= 0 ? '+' : '−'}{formatInr(Math.abs(gap))}
          </dd>
        </div>
        <div>
          <dt>Forecast</dt>
          <dd>{formatInr(projected)}</dd>
        </div>
      </dl>
      <div ref={tip.ref} className={styles.paceChart}>
        <div ref={box} className={styles.paceBox}>
          {width > 0 && (
            <svg
              className={styles.paceSvg}
              width={width}
              height={chartHeight}
              role="img"
              aria-label={`Revenue month to date ${formatInr(actual)}, ${formatInr(Math.abs(gap))} ${gap >= 0 ? 'above' : 'below'} plan of ${formatInr(pace(today))}. Run-rate forecast ${formatInr(projected)} against a target of ${formatInr(target)}.`}
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={styles.paceGrid} />
                  <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" className={styles.paceAxis}>
                    {t === 0 ? '0' : formatInr(t)}
                  </text>
                </g>
              ))}
              {dayTicks.map((d) => (
                <text key={d} x={x(d)} y={chartHeight - 6} textAnchor="middle" className={`${styles.paceAxis} ${d === today ? styles.paceToday : ''}`}>
                  {d === today ? 'Today' : `${d} ${month}`}
                </text>
              ))}
              <defs>
                <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={ACTUAL} stopOpacity="0.18" />
                  <stop offset="100%" stopColor={ACTUAL} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={areaPath} fill={`url(#${fillId})`} stroke="none" />
              {/* The month's target across the chart, labelled at the start where the lines are low. */}
              <line x1={PAD.left} x2={width - PAD.right} y1={y(target)} y2={y(target)} stroke={TARGET} strokeWidth="1.5" />
              <text x={PAD.left + 6} y={y(target) - 8} className={styles.paceTarget}>
                Target {formatInr(target)}
              </text>
              <line x1={x(today)} x2={x(today)} y1={PAD.top} y2={PAD.top + plotH} className={styles.paceTodayLine} />
              <path d={projectionPath} fill="none" stroke={ACTUAL} strokeWidth="2" strokeDasharray="6 5" strokeLinecap="round" opacity="0.7" />
              <path d={actualPath} fill="none" stroke={ACTUAL} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {hover !== undefined && (
                <>
                  <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} className={styles.paceCrosshair} />
                  <circle cx={x(hover)} cy={y(hover <= today ? toDate[hover - 1] : rate * hover)} r="4" fill={ACTUAL} stroke="#ffffff" strokeWidth="2" />
                </>
              )}
              {/* The gap between forecast and target at month end: a bracket joining the two, then the forecast and the gap below. */}
              <line x1={x(daysInMonth)} x2={x(daysInMonth)} y1={y(target)} y2={y(projected)} stroke={gapColour} strokeWidth="4" strokeLinecap="round" />
              <text x={width - PAD.right - 10} y={labelY} textAnchor="end" className={styles.paceEnd}>
                Forecast {formatInr(projected)}
              </text>
              <text x={width - PAD.right - 10} y={labelY + 15} textAnchor="end" className={`${styles.paceEnd} ${endGap < 0 ? styles.paceShort : styles.paceOver}`}>
                {formatInr(Math.abs(endGap))} {endGap < 0 ? 'short of' : 'above'} target
              </text>
              <circle cx={x(daysInMonth)} cy={y(target)} r="4" fill={TARGET} stroke="#ffffff" strokeWidth="2" />
              <circle cx={x(daysInMonth)} cy={y(projected)} r="3" fill={ACTUAL} />
              {hover === undefined && <circle cx={x(today)} cy={y(actual)} r="4" fill={ACTUAL} stroke="#ffffff" strokeWidth="2" />}
              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                const bound = tip.bind(dayTip(day));
                return (
                  <rect
                    key={day}
                    x={x(day - 0.5)}
                    y={PAD.top}
                    width={plotW / daysInMonth}
                    height={plotH}
                    fill="transparent"
                    onMouseEnter={(e) => {
                      setHover(day);
                      bound.onMouseEnter(e);
                    }}
                    onMouseLeave={() => {
                      setHover(undefined);
                      bound.onMouseLeave();
                    }}
                  />
                );
              })}
            </svg>
          )}
        </div>
        {tip.node}
      </div>
      <ul className={charts.legend}>
        <li>
          <span className={styles.lineKey} style={{ borderTopColor: TARGET }} aria-hidden="true" />
          Target
        </li>
        <li>
          <span className={styles.lineKey} style={{ borderTopColor: ACTUAL }} aria-hidden="true" />
          Revenue MTD
        </li>
        <li>
          <span className={`${styles.lineKey} ${styles.lineKeyDashed}`} style={{ borderTopColor: ACTUAL }} aria-hidden="true" />
          Run-rate forecast
        </li>
      </ul>
    </div>
  );
}
