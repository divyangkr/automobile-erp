import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookingsList } from '@/components/sales/BookingsList';
import { LoadingState } from '@/components/ui/AsyncStates';

export const metadata: Metadata = { title: 'Bookings' };

export default function BookingsPage() {
  // BookingsList reads ?status= from the URL, which needs a Suspense boundary.
  return (
    <Suspense fallback={<LoadingState label="Loading bookings…" />}>
      <BookingsList />
    </Suspense>
  );
}
