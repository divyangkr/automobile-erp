import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InvoicesList } from '@/components/finance/InvoicesList';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Invoices' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InvoicesList />
    </Suspense>
  );
}
