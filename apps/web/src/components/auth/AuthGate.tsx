'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/lib/auth/AuthProvider';
import { findActiveNavItem } from '@/lib/navigation';
import { AccessDenied } from './AccessDenied';
import { FullPageState } from './FullPageState';

/** Pages that render without signing in and without the app shell. */
const PUBLIC_PATHS = ['/login'];

/**
 * Front-end route protection:
 * - signed out → redirect to /login (with ?next= to come back);
 * - signed in but the role lacks the page's permission → "Access restricted";
 * - API unreachable while checking the session → message with retry.
 *
 * This is for user experience only. The API enforces the same permissions on every request.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, user, can, retry } = useAuth();
  const isPublic = PUBLIC_PATHS.includes(pathname);

  useEffect(() => {
    if (isPublic || state.status !== 'anonymous') return;
    const params = new URLSearchParams({ next: `${pathname}${window.location.search}` });
    if (state.reason === 'expired') params.set('reason', 'expired');
    router.replace(`/login?${params.toString()}`);
  }, [isPublic, state, pathname, router]);

  if (isPublic) return <>{children}</>;

  if (state.status === 'unavailable') {
    return (
      <FullPageState title="Cannot connect to the ERP server">
        <p>{state.message}</p>
        <Button onClick={retry}>Try again</Button>
      </FullPageState>
    );
  }

  if (!user) return <FullPageState title="Loading…" busy />;

  const area = findActiveNavItem(pathname);
  const allowed = can(area?.permission);
  return <AppShell>{allowed ? children : <AccessDenied area={area?.label ?? 'this page'} roleName={user.roleName} />}</AppShell>;
}
