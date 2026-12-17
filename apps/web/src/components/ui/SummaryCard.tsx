'use client';

import type { ReactNode } from 'react';
import { SegmentedBar } from '@/components/charts/SegmentedBar';
import { SERIES } from '@/components/charts/palette';
import { formatNumber } from '@/lib/format';
import styles from './SummaryCard.module.css';

export interface SummaryPart {
  label: string;
  value: number;
  colour: string;
  /** The text after the label: a share ("53%") or, without it, the number. */
  display?: string;
}

export interface Summary {
  /** The page's key figure. Leave out while loading. */
  figure?: string;
  /** A word or two after the figure, e.g. "open". */
  unit?: string;
  /** A few words at the right of the title, e.g. "14 entries". */
  aside?: ReactNode;
  /** What the figure is made of, as a thin bar. */
  parts?: SummaryPart[];
}

interface SummaryCardProps extends Summary {
  title: string;
  /** The title is the page's only heading. */
  page?: boolean;
}

/** Phones: a page's title and its key figure in one card, with a thin bar of what the figure is made of. */
export function SummaryCard({ title, page = false, figure, unit, aside, parts }: SummaryCardProps) {
  const Title = page ? 'h1' : 'h2';
  const shown = parts?.filter((p) => p.value > 0) ?? [];
  return (
    <div className={styles.card}>
      <div className={styles.top}>
        <Title className={styles.title}>{title}</Title>
        {aside && <span className={styles.aside}>{aside}</span>}
      </div>
      <p className={styles.figure}>
        {figure ?? <span className={styles.placeholder} aria-label="Loading" />}
        {figure && unit && <span className={styles.unit}> {unit}</span>}
      </p>
      {shown.length > 0 && (
        <>
          <SegmentedBar passive legend={false} label={title} segments={shown.map((p) => ({ key: p.label, ...p }))} />
          <ul className={styles.key} aria-hidden="true">
            {shown.map((p) => (
              <li key={p.label}>
                <span className={styles.swatch} style={{ background: p.colour }} />
                {p.label} {p.display ?? formatNumber(p.value)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const OTHER = '#98a2b3';

/**
 * The largest groups as parts, and the rest as "Other": expenses by category, users by role.
 * `share` shows percentages (amounts); without it, the numbers (counts).
 */
export function largestParts<T>(rows: T[], group: (row: T) => string, value: (row: T) => number = () => 1, { keep = 2, share = false } = {}): SummaryPart[] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(group(row), (totals.get(group(row)) ?? 0) + value(row));
  const sorted = [...totals].sort((a, b) => b[1] - a[1]);
  const all = sorted.reduce((sum, [, n]) => sum + n, 0);
  // One group left over keeps its own name.
  const named = sorted.length === keep + 1 ? sorted : sorted.slice(0, keep);
  const rest = sorted.slice(named.length).reduce((sum, [, n]) => sum + n, 0);
  const parts: SummaryPart[] = named.map(([label, n], i) => ({ label, value: n, colour: SERIES[i] ?? OTHER }));
  if (rest > 0) parts.push({ label: 'Other', value: rest, colour: OTHER });
  return share ? withShares(parts, all) : parts;
}

/** Adds each part's percentage. */
export function withShares(parts: SummaryPart[], total = parts.reduce((sum, p) => sum + p.value, 0)): SummaryPart[] {
  return parts.map((p) => {
    const percent = (p.value / Math.max(total, 1)) * 100;
    return { ...p, display: percent > 0 && percent < 1 ? '<1%' : `${Math.round(percent)}%` };
  });
}
