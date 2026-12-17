import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AttendanceView } from '@/components/employees/AttendanceView';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Attendance' };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <AttendanceView />
    </Suspense>
  );
}
