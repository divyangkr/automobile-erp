'use client';

import type { ReactNode } from 'react';
import { formatNumber } from '@/lib/format';
import { usePhone } from '@/lib/hooks/usePhone';
import { CardTags, type CardTagItem } from './CardTag';
import { SummaryCard, type Summary } from './SummaryCard';
import card from './Card.module.css';
import styles from './TableCard.module.css';

interface TableCardProps {
  title: string;
  /** The title is the page's only heading (a list page under a sub-tab). */
  page?: boolean;
  /** How many rows the table has; leave out while loading. */
  count?: number;
  /** What is counted, shown in the count tag: "lead", "enquiry". */
  one?: string;
  many?: string;
  /** A second tag after the count, e.g. a total, or a danger-toned urgent figure. */
  note?: CardTagItem | false;
  /** Phones: the key figure beside the title, instead of the count and note. */
  summary?: Summary;
  /** A FilterBar, CardTabs, or both. */
  filters?: ReactNode;
  /** The main action. On phones it floats above the bottom bar. */
  action?: ReactNode;
  children: ReactNode;
}

/**
 * A table with one compact header: title and count, then its search and filters, then its main action.
 * On phones: a summary card, the search and filters, then the list.
 */
export function TableCard({ title, page = false, count, one = 'record', many = `${one}s`, note, summary, filters, action, children }: TableCardProps) {
  const phone = usePhone();
  const Title = page ? 'h1' : 'h2';
  const heading = (
    <div className={styles.heading}>
      <Title className={styles.title}>{title}</Title>
      <CardTags items={[count !== undefined && `${formatNumber(count)} ${count === 1 ? one : many}`, note]} />
    </div>
  );

  if (phone) {
    const summarised = page || summary !== undefined;
    return (
      <div className={styles.phone}>
        {summarised && (
          <SummaryCard title={title} page={page} {...summary} figure={count === undefined ? undefined : (summary?.figure ?? formatNumber(count))} />
        )}
        {filters && summarised && <div className={styles.phoneTools}>{filters}</div>}
        <section className={card.card} aria-label={summarised ? title : undefined}>
          {!summarised && (
            <header className={styles.header}>
              {heading}
              {filters && <div className={styles.tools}>{filters}</div>}
              {action}
            </header>
          )}
          <div className={card.content}>{children}</div>
        </section>
        {action && summarised && <div data-phone-fab>{action}</div>}
      </div>
    );
  }

  return (
    <section className={card.card}>
      <header className={styles.header}>
        {heading}
        {filters && <div className={styles.tools}>{filters}</div>}
        {action && <div className={styles.action}>{action}</div>}
      </header>
      <div className={card.content}>{children}</div>
    </section>
  );
}
