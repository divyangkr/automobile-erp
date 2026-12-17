import type { ReactNode } from 'react';
import { Illustration, type Art } from '@/components/charts/Illustration';
import type { QueryState } from '@/lib/hooks/useApiQuery';
import { Button } from './Button';
import styles from './AsyncStates.module.css';

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className={styles.state} role="status" aria-live="polite">
      <span className={styles.spinner} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className={`${styles.state} ${styles.error}`} role="alert">
      <p className={styles.title}>Could not load this information</p>
      <p>{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  art?: Art;
  /** Offers "Clear filters", when filters are what hides everything. */
  onClear?: () => void;
  children?: ReactNode;
}

/** Nothing to show: a small picture that fits the page, what is empty, and what to do about it. */
export function EmptyState({ title, art, onClear, children }: EmptyStateProps) {
  return (
    <div className={styles.state}>
      {art && <Illustration art={art} />}
      <p className={styles.title}>{title}</p>
      {children && <div>{children}</div>}
      {onClear && (
        <Button variant="secondary" size="sm" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </div>
  );
}

interface AsyncContentProps<T> {
  state: QueryState<T>;
  onRetry?: () => void;
  loadingLabel?: string;
  /** Return true when the loaded data has nothing to show. */
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  children: (data: T) => ReactNode;
}

/**
 * Renders the loading, error, empty and loaded states of a useApiQuery result:
 *
 *   <AsyncContent state={state} onRetry={reload} isEmpty={(rows) => rows.length === 0} empty={<EmptyState title="No users" />}>
 *     {(rows) => <DataTable rows={rows} … />}
 *   </AsyncContent>
 */
export function AsyncContent<T>({ state, onRetry, loadingLabel, isEmpty, empty, children }: AsyncContentProps<T>) {
  if (state.status === 'loading') return <LoadingState label={loadingLabel} />;
  if (state.status === 'error') return <ErrorState message={state.message} onRetry={onRetry} />;
  if (isEmpty?.(state.data)) return <>{empty ?? <EmptyState title="Nothing to show yet" />}</>;
  return <>{children(state.data)}</>;
}
