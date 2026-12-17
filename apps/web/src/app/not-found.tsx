import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';

export default function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" description="No page at this address" />
      <Card>
        <Link href="/dashboard" style={{ color: 'var(--color-primary)', fontWeight: 500 }}>
          Go to the dashboard
        </Link>
      </Card>
    </>
  );
}
