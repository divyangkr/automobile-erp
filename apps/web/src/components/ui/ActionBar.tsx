import type { ReactNode } from 'react';
import styles from './ActionBar.module.css';

/**
 * A page's buttons in one row: at the right of the title line on wider screens (the bottom right corner belongs to the
 * chat button), a full-width bar fixed above the bottom bar on phones. Put it in the title line; render nothing when no button is allowed.
 */
export function ActionBar({ label = 'Actions', children }: { label?: string; children: ReactNode }) {
  return (
    <div className={styles.bar} role="group" aria-label={label}>
      {children}
    </div>
  );
}
