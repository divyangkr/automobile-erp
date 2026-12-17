import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LeadsList } from '@/components/crm/LeadsList';
import { NewLead } from '@/components/crm/NewLead';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'New lead' };

/** The list, with the "New lead" box open over it (closing it goes back to the list). */
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <LeadsList />
      <NewLead />
    </Suspense>
  );
}
