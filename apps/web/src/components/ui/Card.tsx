import type { ReactNode } from 'react';
import type { Department } from '@/lib/departments';
import { CardTags, type CardTagItem } from './CardTag';
import { DepartmentTag, accentStyle } from './DepartmentTag';
import styles from './Card.module.css';

interface CardProps {
  title?: string;
  /** Small tags beside the title: a count ("19 enquiries") or an urgent figure ("5 overdue", danger tone). */
  tag?: CardTagItem | (CardTagItem | false | null | undefined)[];
  /** The card's one control, on the title line: a period switch, "See all 8 →". */
  actions?: ReactNode;
  /** Remove body padding, e.g. for edge-to-edge tables. */
  flush?: boolean;
  /** Dashboard: the department the card belongs to (colour stripe and name). */
  department?: Department;
  children: ReactNode;
}

export function Card({ title, tag, actions, flush = false, department, children }: CardProps) {
  const hasHeader = Boolean(title || actions);
  return (
    <section className={`${styles.card} ${department ? styles.accent : ''}`} style={accentStyle(department)}>
      {hasHeader && (
        <header className={styles.header}>
          <div className={styles.heading}>
            {title && (
              <div className={styles.titleRow}>
                <h2 className={styles.title}>{title}</h2>
                {tag !== undefined && <CardTags items={Array.isArray(tag) ? tag : [tag]} />}
                {department && <DepartmentTag department={department} />}
              </div>
            )}
          </div>
          {actions && <div className={styles.actions}>{actions}</div>}
        </header>
      )}
      <div className={`${styles.content} ${flush ? '' : styles.body}`}>{children}</div>
    </section>
  );
}
