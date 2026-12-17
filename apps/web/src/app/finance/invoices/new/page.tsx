import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InvoicesList } from '@/components/finance/InvoicesList';
import { NewInvoice } from '@/components/finance/NewInvoice';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'New invoice' };

/** The list, with the "New invoice" box open over it (closing it goes back to the list). */
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <InvoicesList />
      <NewInvoice />
    </Suspense>
  );
}
