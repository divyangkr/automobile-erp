import type { Metadata } from 'next';
import { Suspense } from 'react';
import { QuotationsList } from '@/components/sales/QuotationsList';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Quotations' };

export default function QuotationsPage() {
  // QuotationsList reads ?status= from the URL, which needs a Suspense boundary.
  return (
    <Suspense fallback={<LoadingState label="Loading quotations…" />}>
      <QuotationsList />
    </Suspense>
  );
}
