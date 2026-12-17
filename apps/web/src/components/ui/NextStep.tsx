import type { ReactNode } from 'react';
import styles from './NextStep.module.css';

interface NextStepProps {
  /** What to do, e.g. "Issue the invoice". */
  title: string;
  detail?: ReactNode;
  /** e.g. "12 days late": shown in red. */
  late?: string;
  /** The page's one primary button. On phones it is in a bar that stays above the bottom bar. */
  children?: ReactNode;
}

/** What to do next with a record, right under its title. */
export function NextStep({ title, detail, late, children }: NextStepProps) {
  return (
    <section className={`${styles.step} ${late ? styles.isLate : ''}`} aria-label="Next step">
      <span className={styles.icon} aria-hidden="true">
        <svg viewBox="0 0 20 20" width="18" height="18">
          <path d="M4 10h11M11 5.5 15.5 10 11 14.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <div className={styles.text}>
        <p className={styles.label}>
          Next step
          {late && <span className={styles.late}>{late}</span>}
        </p>
        <p className={styles.title}>{title}</p>
        {detail && <p className={styles.detail}>{detail}</p>}
      </div>
      {children && (
        <div className={styles.actions} data-phone-bar>
          {children}
        </div>
      )}
    </section>
  );
}
