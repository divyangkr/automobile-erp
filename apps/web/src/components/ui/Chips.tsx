import type React from 'react';
import { Fragment } from 'react';
import type { BadgeTone } from './Badge';
import styles from './Chips.module.css';

export interface Chip {
  label: string;
  /** Warning and danger facts are coloured text; other tones read as plain secondary text. */
  tone?: BadgeTone;
}

/**
 * Short facts as one line of secondary text, e.g. in a card subtitle: "12 leads · 3 overdue". Falsy items are skipped.
 * Not badges: badges are kept for record status (Overdue, Paid, Delivered, …).
 */
export function Chips({ items }: { items: (Chip | string | false | null | undefined)[] }) {
  const facts = items.filter(Boolean).map((item) => (typeof item === 'string' ? { label: item } : (item as Chip)));
  return (
    <span className={styles.facts}>
      {facts.map((fact, index) => (
        <Fragment key={fact.label}>
          {index > 0 && (
            <span className={styles.separator} aria-hidden="true">
              ·
            </span>
          )}
          <span className={fact.tone === 'danger' || fact.tone === 'warning' ? styles[fact.tone] : undefined}>{fact.label}</span>
        </Fragment>
      ))}
    </span>
  );
}

/** One figure or note as text, coloured only when it needs attention (e.g. "None" available in red). */
export function Fact({ tone, children }: { tone?: BadgeTone; children: React.ReactNode }) {
  return <span className={tone === 'danger' || tone === 'warning' || tone === 'success' ? styles[tone] : undefined}>{children}</span>;
}
