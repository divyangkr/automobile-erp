'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DemoAccount, RoleKey } from '@erp/shared-types';
import { Illustration } from '@/components/charts/Illustration';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/DataTable';
import { TextField } from '@/components/ui/FormField';
import { getDemoAccounts } from '@/lib/api/auth';
import { ApiError, errorMessage } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/AuthProvider';
import { safeNextPath } from '@/lib/auth/permissions';
import { config } from '@/lib/config';
import { useForm } from '@/lib/forms/useForm';
import { rules } from '@/lib/forms/validation';
import { useApiQuery } from '@/lib/hooks/useApiQuery';
import styles from './LoginForm.module.css';

const INITIAL_VALUES = { email: '', password: '' };

/** What each sample user can explore, in a few words. */
const ROLE_SCOPE: Record<RoleKey, string> = {
  admin: 'Everything, including users',
  sales_executive: 'Leads, quotations, bookings',
  inventory_manager: 'Stock, receiving, allocation',
  accounts_executive: 'Invoices, payments, expenses',
};

/** Sample users, or null when demo login is switched off on the API (it answers 404). */
async function loadDemoAccounts(signal: AbortSignal): Promise<DemoAccount[] | null> {
  try {
    return await getDemoAccounts(signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** Sign-in page: email/password form plus one-click sample users for demonstrations. */
export function LoginForm() {
  const router = useRouter();
  const { state, login, loginAsDemoUser } = useAuth();
  const [nextPath, setNextPath] = useState('/dashboard');
  const [expired, setExpired] = useState(false);
  const [demoBusy, setDemoBusy] = useState<string>();
  const [demoError, setDemoError] = useState<string>();
  const [emailOpen, setEmailOpen] = useState(false);
  const demoAccounts = useApiQuery(loadDemoAccounts);

  // Read ?next= and ?reason= once on the client (keeps the page statically rendered).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNextPath(safeNextPath(params.get('next')));
    setExpired(params.get('reason') === 'expired');
  }, []);

  // Already signed in (or just signed in): continue to the requested page.
  useEffect(() => {
    if (state.status === 'authenticated') router.replace(nextPath);
  }, [state.status, nextPath, router]);

  const form = useForm({
    initialValues: INITIAL_VALUES,
    rules: {
      email: [rules.required('Email'), rules.email()],
      password: [rules.required('Password')],
    },
    onSubmit: async (values) => {
      await login(values.email.trim(), values.password);
    },
  });

  const signInAs = async (account: DemoAccount) => {
    setDemoBusy(account.id);
    setDemoError(undefined);
    try {
      await loginAsDemoUser(account.id);
    } catch (error) {
      setDemoError(errorMessage(error));
      setDemoBusy(undefined);
    }
  };

  const showDemo = !(demoAccounts.state.status === 'success' && demoAccounts.state.data === null);
  const showDemoText = showDemo ? 'Choose a sample user to explore' : 'Sign in to continue';
  const showForm = !showDemo || emailOpen || expired;
  const brand = (
    <div className={styles.brand}>
      <span className={styles.logo} aria-hidden="true">
        DM
      </span>
      <div>
        <h1 className={styles.title}>{config.dealershipName} ERP</h1>
        <p className={styles.subtitle}>{showDemoText}</p>
      </div>
      <span className={styles.scene}>
        <Illustration art="done" width={104} />
      </span>
    </div>
  );

  const accounts = demoAccounts.state.status === 'success' ? demoAccounts.state.data : undefined;
  return (
    <div className={styles.page}>
      <section className={styles.panel} aria-labelledby={showDemo ? 'demo-heading' : undefined}>
        {brand}

        {expired && !form.formError && <Alert tone="info">Your session has ended. Please sign in again.</Alert>}

        {showDemo && (
          <>
            <h2 id="demo-heading" className="visually-hidden">
              Sample users
            </h2>
            {demoError && <Alert tone="error">{demoError}</Alert>}
            {demoAccounts.state.status === 'loading' && <p className={styles.note}>Loading sample users…</p>}
            {demoAccounts.state.status === 'error' && (
              <Alert
                tone="warning"
                action={
                  <Button variant="secondary" size="sm" onClick={demoAccounts.reload}>
                    Retry
                  </Button>
                }
              >
                {demoAccounts.state.message}
              </Alert>
            )}
            {accounts?.length === 0 && <p className={styles.note}>No sample users are available.</p>}
            {accounts && accounts.length > 0 && (
              <ul className={styles.accounts}>
                {accounts.map((account) => (
                  <li key={account.id}>
                    <button type="button" className={styles.account} onClick={() => void signInAs(account)} disabled={demoBusy !== undefined}>
                      <Avatar name={account.name} />
                      <span className={styles.accountText}>
                        <span className={styles.accountName}>{account.name}</span>
                        <span className={styles.accountScope}>{demoBusy === account.id ? 'Signing in…' : ROLE_SCOPE[account.role]}</span>
                        <span className={styles.accountRoleLine}>{demoBusy === account.id ? 'Signing in…' : account.roleName}</span>
                      </span>
                      <span className={styles.accountRole}>
                        {account.roleName}
                      </span>
                      <span className={styles.chevron} aria-hidden="true">
                        ›
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {showForm ? (
          <>
            {showDemo && <h2 className={styles.sectionTitle}>Sign in with email</h2>}
            {form.formError && <Alert tone="error">{form.formError}</Alert>}
            <form className={styles.form} onSubmit={(event) => void form.handleSubmit(event)} noValidate>
              <TextField label="Email" type="email" autoComplete="username" required {...form.field('email')} />
              <TextField label="Password" type="password" autoComplete="current-password" required {...form.field('password')} />
              <Button type="submit" loading={form.submitting} className={styles.submit}>
                Sign in
              </Button>
            </form>
          </>
        ) : (
          <div className={styles.footer}>
            <span>
              Password <code>Demo@123</code>
            </span>
            <button type="button" className={styles.linkButton} onClick={() => setEmailOpen(true)}>
              Sign in with email
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
