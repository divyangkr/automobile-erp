import type { ReactNode } from 'react';
import { CardTags, type CardTagItem } from './CardTag';
import styles from './FoldCard.module.css';

/** A card for finished or background details: only its title line shows until it is opened. */
export function FoldCard({ title, tag, flush = false, children }: { title: string; tag?: CardTagItem; flush?: boolean; children: ReactNode }) {
  return (
    <section className={styles.card}>
      <details className={styles.fold}>
        <summary className={styles.summary}>
          <h2 className={styles.title}>{title}</h2>
          {tag !== undefined && <CardTags items={[tag]} />}
          <svg className={styles.chevron} viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path d="m5.5 8 4.5 4.5L14.5 8" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>
        <div className={flush ? undefined : styles.body}>{children}</div>
      </details>
    </section>
  );
}
