'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { IsoDate } from '@erp/shared-types';
import { daysBetween, localToday } from '@/lib/dashboard/date-range';
import { lateText } from '@/lib/dates';
import { plural } from '@/lib/format';
import { formatShortDate } from '@/lib/format';
import { Badge } from './Badge';
import buttons from './Button.module.css';
import styles from './TaskList.module.css';

export interface TaskItem {
  id: string;
  title: string;
  /** Where the title links to (the record). */
  href?: string;
  /** One line of context; the due date is added in front. */
  context?: string;
  due: IsoDate;
  urgency: 'overdue' | 'today' | 'upcoming';
  /** The direct action beside the row, e.g. Call, Allocate, Invoice: a page, or a popup opened here. */
  action?: { label: string; href: string } | { label: string; onSelect: () => void };
}

const ACTION = `${buttons.button} ${buttons.secondary} ${buttons.sm} ${styles.action}`;
const ORDER = { overdue: 0, today: 1, upcoming: 2 } as const;

/**
 * Tasks and pending items as compact rows: overdue first, then by due date. Each row has a short title, one line of
 * context with the due date, and its action button. Shows the first few, with "See all" when there are more.
 */
export function TaskList({
  items,
  limit = 5,
  seeAll,
  tagBesideTitle = false,
}: {
  items: TaskItem[];
  limit?: number;
  seeAll?: { href?: string; label?: string };
  /** The Overdue / Today tag sits right after the title ("8 days overdue") instead of beside the action. */
  tagBesideTitle?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const sorted = [...items].sort((a, b) => ORDER[a.urgency] - ORDER[b.urgency] || a.due.localeCompare(b.due) || a.title.localeCompare(b.title));
  const shown = expanded ? sorted : sorted.slice(0, limit);
  return (
    <>
      <ul className={styles.list}>
        {shown.map((task) => (
          <li key={task.id} className={styles.row}>
            <div className={styles.main}>
              <p className={tagBesideTitle ? `${styles.title} ${styles.titleWithTag}` : styles.title}>
                <span className={styles.titleText}>
                  {task.href ? (
                    <Link href={task.href} className={styles.titleLink}>
                      {task.title}
                    </Link>
                  ) : (
                    task.title
                  )}
                </span>
                {tagBesideTitle && <UrgencyTag task={task} overdue />}
              </p>
              <p className={styles.context}>
                {task.urgency === 'overdue' ? 'Was due' : 'Due'} {task.urgency === 'today' ? 'today' : formatShortDate(task.due)}
                {task.context ? ` · ${task.context}` : ''}
              </p>
            </div>
            <div className={styles.side}>
              {!tagBesideTitle && <UrgencyTag task={task} />}
              {task.action &&
                ('href' in task.action ? (
                  <Link href={task.action.href} className={ACTION}>
                    {task.action.label}
                  </Link>
                ) : (
                  <button type="button" className={ACTION} onClick={task.action.onSelect} aria-label={`${task.action.label}: ${task.title}`}>
                    {task.action.label}
                  </button>
                ))}
            </div>
          </li>
        ))}
      </ul>
      {seeAll?.href && items.length > shown.length && (
        <Link href={seeAll.href} className={styles.seeAll}>
          {seeAll.label ?? 'See all'} ({items.length}) →
        </Link>
      )}
      {seeAll && !seeAll.href && items.length > limit && (
        <button type="button" className={styles.seeAll} onClick={() => setExpanded((value) => !value)} aria-expanded={expanded}>
          {expanded ? 'Show fewer' : `${seeAll.label ?? 'See all'} (${items.length})`}
        </button>
      )}
    </>
  );
}

function UrgencyTag({ task, overdue = false }: { task: TaskItem; overdue?: boolean }) {
  if (task.urgency === 'today') return <Badge tone="warning">Today</Badge>;
  if (task.urgency !== 'overdue') return null;
  const days = daysBetween(task.due, localToday());
  const text = overdue ? (days > 0 ? `${plural(days, 'day')} overdue` : 'Overdue') : (lateText(task.due) ?? 'Late');
  return <Badge tone="danger">{text}</Badge>;
}
