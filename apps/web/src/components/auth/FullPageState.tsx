import type { ReactNode } from 'react';
import styles from './FullPageState.module.css';

/** Centred message used before the app shell is available (checking the session, API down). */
export function FullPageState({ title, children, busy = false }: { title: string; children?: ReactNode; busy?: boolean }) {
  return (
    <div className={styles.page} role={busy ? 'status' : undefined} aria-live="polite">
      <div className={styles.box}>
        {busy && <span className={styles.spinner} aria-hidden="true" />}
        <p className={styles.title}>{title}</p>
        {children && <div className={styles.body}>{children}</div>}
      </div>
    </div>
  );
}
