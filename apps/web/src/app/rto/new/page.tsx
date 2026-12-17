import type { Metadata } from 'next';
import { RegistrationsView } from '@/components/registrations/RegistrationsView';

export const metadata: Metadata = { title: 'New registration' };

/** Registrations, with the new-registration box open over it. ?bookingId= picks the booking. */
export default async function Page({ searchParams }: { searchParams: Promise<{ bookingId?: string }> }) {
  const { bookingId } = await searchParams;
  return <RegistrationsView creating bookingId={bookingId} />;
}
