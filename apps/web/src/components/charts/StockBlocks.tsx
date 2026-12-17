'use client';

import Link from 'next/link';
import { formatNumber, plural } from '@/lib/format';
import { inkOn } from './palette';
import { TipBody, useChartTooltip } from './Tooltip';
import charts from './Charts.module.css';
import styles from './Graphics.module.css';

export interface StockGroup {
  key: string;
  label: string;
  count: number;
  colour: string;
  /** Where the group's block leads, e.g. the stock list filtered to it. */
  href?: string;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The layout box: wider than tall, like the card. Positions are turned into percentages. */
const BOX = { w: 250, h: 100 };

/** Squarified treemap: each block's area is its share of the total, laid out so blocks stay close to square. */
function squarify(values: number[], box: Rect): Rect[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return [];
  const scale = (box.w * box.h) / total;
  const areas = values.map((v) => v * scale);
  const out: Rect[] = [];
  let rest = { ...box };
  let i = 0;
  const worst = (row: number[], side: number) => {
    const sum = row.reduce((a, b) => a + b, 0);
    const max = Math.max(...row);
    const min = Math.min(...row);
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  while (i < areas.length) {
    const side = Math.min(rest.w, rest.h);
    const row = [areas[i]];
    let j = i + 1;
    while (j < areas.length && worst([...row, areas[j]], side) <= worst(row, side)) row.push(areas[j++]);
    const sum = row.reduce((a, b) => a + b, 0);
    if (rest.w >= rest.h) {
      // A column on the left.
      const w = sum / rest.h;
      let y = rest.y;
      for (const a of row) {
        out.push({ x: rest.x, y, w, h: a / w });
        y += a / w;
      }
      rest = { x: rest.x + w, y: rest.y, w: rest.w - w, h: rest.h };
    } else {
      // A row along the top.
      const h = sum / rest.w;
      let x = rest.x;
      for (const a of row) {
        out.push({ x, y: rest.y, w: a / h, h });
        x += a / h;
      }
      rest = { x: rest.x, y: rest.y + h, w: rest.w, h: rest.h - h };
    }
    i = j;
  }
  return out;
}

/** How much a block can show, from its size in layout units: everything, the count alone, or nothing. */
function fit(r: Rect): 'full' | 'count' | 'none' {
  if (r.w >= 60 && r.h >= 40) return 'full';
  if (r.w >= 14 && r.h >= 16) return 'count';
  return 'none';
}

/**
 * Vehicles by stock state as blocks sized by count, so the largest group is visibly the largest at any fleet size.
 * Groups keep their colour whatever their size. A large block shows its count, name and share; a small one its count;
 * the legend and tooltip name every block. Blocks with an `href` open that list.
 */
export function StockBlocks({ groups }: { groups: StockGroup[] }) {
  const tip = useChartTooltip();
  const total = groups.reduce((sum, g) => sum + g.count, 0);
  const shown = groups.filter((g) => g.count > 0).sort((a, b) => b.count - a.count);
  const rects = squarify(
    shown.map((g) => g.count),
    { x: 0, y: 0, ...BOX },
  );

  return (
    <div className={styles.stock}>
      <div className={styles.stockBox} ref={tip.ref} role="img" aria-label={`${plural(total, 'vehicle')}: ${groups.map((g) => `${g.count} ${g.label.toLowerCase()}`).join(', ')}`}>
        {shown.map((g, i) => {
          const r = rects[i];
          const share = Math.round((g.count / total) * 100);
          const room = fit(r);
          const fill = (
            <>
              {room !== 'none' && <strong>{formatNumber(g.count)}</strong>}
              {room === 'full' && (
                <span>
                  {g.label} · {share}%
                </span>
              )}
            </>
          );
          const fillProps = {
            className: `${styles.stockFill} ${room === 'count' ? styles.stockSmall : ''}`,
            style: { background: g.colour, color: inkOn(g.colour) },
          };
          return (
            <span
              key={g.key}
              className={styles.stockBlock}
              style={{
                left: `${(r.x / BOX.w) * 100}%`,
                top: `${(r.y / BOX.h) * 100}%`,
                width: `${(r.w / BOX.w) * 100}%`,
                height: `${(r.h / BOX.h) * 100}%`,
              }}
              {...tip.bind(<TipBody lines={[{ label: g.label, value: `${plural(g.count, 'vehicle')} · ${share}%`, colour: g.colour }]} />)}
            >
              {g.href ? (
                <Link href={g.href} {...fillProps} aria-label={`${g.label}: ${plural(g.count, 'vehicle')}`}>
                  {fill}
                </Link>
              ) : (
                <span {...fillProps}>{fill}</span>
              )}
            </span>
          );
        })}
        {tip.node}
      </div>
      <ul className={charts.legend}>
        {groups.map((g) => (
          <li key={g.key}>
            <span className={charts.key} style={{ background: g.colour }} aria-hidden="true" />
            {g.label} <strong>{formatNumber(g.count)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
