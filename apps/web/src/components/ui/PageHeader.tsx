import type { ReactNode } from 'react';
import styles from './PageHeader.module.css';

interface PageHeaderProps {
  title: string;
  /** A count ("24 leads") or the period shown; not a sentence. */
  description?: ReactNode;
  /** The module's sub-tab already shows the title: it is kept for screen readers, and the count takes its place. */
  tabbed?: boolean;
  /** Phones: the top bar shows the title already (a section's own page). */
  inBar?: boolean;
  /** The page's main action. On phones it floats above the bottom bar. */
  actions?: ReactNode;
  /** The period switch: always at the right-hand end. */
  period?: ReactNode;
}

export function PageHeader({ title, description, tabbed = false, inBar = false, actions, period }: PageHeaderProps) {
  return (
    <div className={[styles.root, tabbed && styles.tabbed, inBar && styles.inBar].filter(Boolean).join(' ')}>
      <div className={styles.heading}>
        <h1 className={tabbed ? 'visually-hidden' : styles.title}>{title}</h1>
        {description && <div className={styles.description}>{description}</div>}
      </div>
      {actions && (
        <div className={styles.actions} data-phone-fab>
          {actions}
        </div>
      )}
      {period}
    </div>
  );
}
