'use client';

import { useEffect } from 'react';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';

/** Route-level error boundary: keeps the shell visible if a page fails to render. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <>
      <PageHeader title="Something went wrong" description="Could not display this page" />
      <Card>
        <button
          type="button"
          onClick={reset}
          style={{
            height: 36,
            padding: '0 16px',
            border: 0,
            borderRadius: 'var(--radius-md)',
            background: 'var(--color-primary)',
            color: '#fff',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          Try again
        </button>
      </Card>
    </>
  );
}
