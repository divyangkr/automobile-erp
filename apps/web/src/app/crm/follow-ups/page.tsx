import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FollowUpsView } from '@/components/crm/FollowUpsView';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Follow-ups' };

export default function FollowUpsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <FollowUpsView />
    </Suspense>
  );
}
