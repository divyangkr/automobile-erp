import type { Metadata } from 'next';
import { BookingDetail } from '@/components/sales/BookingDetail';

export const metadata: Metadata = { title: 'Booking' };

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  return <BookingDetail key={id} id={decodeURIComponent(id)} created={created === '1'} />;
}
