import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';

/** Shown in place of a page the signed-in user's role cannot open. */
export function AccessDenied({ area, roleName }: { area: string; roleName: string }) {
  return (
    <>
      <PageHeader title="Access restricted" description={`No access to ${area} for ${roleName}`} />
      <Card>
        <p style={{ marginBottom: 'var(--space-3)', color: 'var(--color-text-secondary)' }}>
          If you need this area for your work, ask an administrator to change your role.
        </p>
        <Link href="/dashboard" style={{ color: 'var(--color-primary)', fontWeight: 500 }}>
          Go to the dashboard
        </Link>
      </Card>
    </>
  );
}
