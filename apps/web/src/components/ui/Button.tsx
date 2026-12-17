import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './Button.module.css';

/** `add` is for buttons that start a new record ("New lead", "Add expense"): navy like the sidebar, with a plus. */
export type ButtonVariant = 'primary' | 'add' | 'secondary' | 'danger' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  /** Shows a spinner and disables the button. */
  loading?: boolean;
}

export function Button({ variant = 'primary', size = 'md', loading = false, disabled, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={[styles.button, styles[variant], styles[size], className].filter(Boolean).join(' ')}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <span className={styles.spinner} aria-hidden="true" />}
      {children}
    </button>
  );
}

/** A link that looks like a button, for actions that open another page. */
export function ButtonLink({ href, variant = 'primary', size = 'md', children, ...rest }: { href: string; variant?: ButtonVariant; size?: 'sm' | 'md'; children: ReactNode; 'aria-label'?: string }) {
  return (
    <Link href={href} className={[styles.button, styles[variant], styles[size]].join(' ')} {...rest}>
      {children}
    </Link>
  );
}
