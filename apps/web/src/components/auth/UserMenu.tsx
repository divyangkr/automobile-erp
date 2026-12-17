'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DemoAccount } from '@erp/shared-types';
import { getDemoAccounts } from '@/lib/api/auth';
import { errorMessage } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { initials } from '@/lib/auth/permissions';
import styles from './UserMenu.module.css';

type DemoState = { status: 'idle' | 'loading' } | { status: 'error'; message: string } | { status: 'ready'; accounts: DemoAccount[] };

/** User button with a menu: switch to another sample user, or sign out. In the sidebar it fills the width and opens upwards. */
export function UserMenu({ inSidebar = false }: { inSidebar?: boolean }) {
  const router = useRouter();
  const { user, loginAsDemoUser, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [demo, setDemo] = useState<DemoState>({ status: 'idle' });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const rootRef = useRef<HTMLDivElement>(null);

  // Load the sample users the first time the menu opens.
  useEffect(() => {
    if (!open || demo.status !== 'idle') return;
    setDemo({ status: 'loading' });
    getDemoAccounts()
      .then((accounts) => setDemo({ status: 'ready', accounts }))
      .catch((error: unknown) => setDemo({ status: 'error', message: errorMessage(error) }));
  }, [open, demo.status]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;

  const switchTo = async (account: DemoAccount) => {
    setBusy(true);
    setActionError(undefined);
    try {
      await loginAsDemoUser(account.id);
      setOpen(false);
      router.push('/dashboard');
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    await logout();
    // AuthGate sends signed-out users to /login.
  };

  return (
    <div className={`${styles.root} ${inSidebar ? styles.sidebar : ''}`} ref={rootRef}>
      <button
        type="button"
        className={styles.trigger}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls={inSidebar ? 'user-menu-side' : 'user-menu'}
      >
        <span className={styles.avatar} aria-hidden="true">
          {initials(user.name)}
        </span>
        <span className={styles.text}>
          <span className={styles.name}>{user.name}</span>
          <span className={styles.role}>{user.roleName}</span>
        </span>
      </button>

      {open && (
        <div id={inSidebar ? 'user-menu-side' : 'user-menu'} className={styles.menu}>
          <div className={styles.section}>
            <p className={styles.signedIn}>Signed in as</p>
            <p className={styles.email}>{user.email}</p>
          </div>

          <div className={styles.section}>
            <p className={styles.heading}>Switch to a sample user</p>
            {(demo.status === 'idle' || demo.status === 'loading') && <p className={styles.note}>Loading sample users…</p>}
            {demo.status === 'error' && <p className={styles.errorText}>{demo.message}</p>}
            {demo.status === 'ready' && demo.accounts.length === 0 && <p className={styles.note}>No sample users available.</p>}
            {demo.status === 'ready' && (
              <ul className={styles.accounts}>
                {demo.accounts.map((account) => (
                  <li key={account.id}>
                    <button
                      type="button"
                      className={styles.account}
                      onClick={() => void switchTo(account)}
                      disabled={busy || account.id === user.id}
                      aria-current={account.id === user.id ? 'true' : undefined}
                    >
                      <span className={styles.accountName}>{account.name}</span>
                      <span className={styles.accountRole}>{account.id === user.id ? 'Current user' : account.roleName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {actionError && <p className={styles.errorText}>{actionError}</p>}
          </div>

          <div className={styles.section}>
            <button type="button" className={styles.signOut} onClick={() => void signOut()} disabled={busy}>
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
