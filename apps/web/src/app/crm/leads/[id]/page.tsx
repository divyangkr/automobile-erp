import type { Metadata } from 'next';
import { LeadDetail } from '@/components/crm/LeadDetail';

export const metadata: Metadata = { title: 'Lead' };

/** `?next=quote` or `?next=test-drive` (from "New lead") opens that popup once the lead has loaded. */
export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ next?: string }> }) {
  const { id } = await params;
  const { next } = await searchParams;
  return <LeadDetail key={id} id={decodeURIComponent(id)} start={next === 'quote' || next === 'test-drive' ? next : undefined} />;
}
