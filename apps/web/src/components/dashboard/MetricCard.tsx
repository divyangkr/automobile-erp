import Link from 'next/link';
import type { ReactNode } from 'react';
import { DepartmentTag, accentStyle } from '@/components/ui/DepartmentTag';
import type { Department } from '@/lib/departments';
import type { QueryState } from '@/lib/hooks/useApiQuery';
import styles from './MetricCard.module.css';

interface MetricCardProps<T> {
  label: string;
  /** Page the whole card opens. */
  href: string;
  state: QueryState<T>;
  /** The one big figure. */
  value: (data: T) => string;
  /** One line of supporting context, e.g. "3 in transit · 1 to inspect". */
  context?: (data: T) => ReactNode;
  /** A small picture of the figure (a passive SegmentedBar), drawn under the number. */
  visual?: (data: T) => ReactNode;
  onRetry: () => void;
  /** The department the figure belongs to: a colour stripe and its name. */
  department?: Department;
}

/**
 * Summary card: label, one big number, an optional small chart, one line of context. The whole card is a link; cards in a row share a height.
 * Shows its own loading and error states.
 */
export function MetricCard<T>({ label, href, state, value, context, visual, onRetry, department }: MetricCardProps<T>) {
  const accent = department ? styles.accent : '';
  const tag = department && <DepartmentTag department={department} />;
  if (state.status === 'error') {
    return (
      <div className={`${styles.card} ${styles.failed} ${accent}`} style={accentStyle(department)} role="group" aria-label={label}>
        <p className={styles.label}>
          <span>{label}</span>
          {tag}
        </p>
        <p className={styles.value}>—</p>
        <p className={styles.context}>
          <span className={styles.errorText}>{state.message}</span>{' '}
          <button type="button" className={styles.retry} onClick={onRetry}>
            Try again
          </button>
        </p>
      </div>
    );
  }

  const loading = state.status === 'loading';
  return (
    <Link href={href} className={`${styles.card} ${styles.link} ${accent}`} style={accentStyle(department)} aria-busy={loading || undefined}>
      <p className={`${styles.label} ${styles.arrow}`}>
        <span>{label}</span>
        {tag}
      </p>
      <p className={styles.value}>{loading ? <span className={styles.placeholder} aria-label="Loading" /> : value(state.data)}</p>
      {visual && <div className={styles.visual}>{loading ? <span className={styles.visualPlaceholder} /> : visual(state.data)}</div>}
      {context && <p className={styles.context}>{loading ? ' ' : context(state.data)}</p>}
    </Link>
  );
}
