import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LeadsList } from '@/components/crm/LeadsList';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Leads' };

export default function LeadsPage() {
  // LeadsList reads ?status= from the URL, which needs a Suspense boundary.
  return (
    <Suspense fallback={<LoadingState label="Loading leads…" />}>
      <LeadsList />
    </Suspense>
  );
}
