import type { Metadata } from 'next';
import { Suspense } from 'react';
import { QuotationsList } from '@/components/sales/QuotationsList';
import { NewQuotation } from '@/components/sales/NewQuotation';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'New quotation' };

/** The list, with the "New quotation" box open over it (closing it goes back to the list). */
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <QuotationsList />
      <NewQuotation />
    </Suspense>
  );
}
