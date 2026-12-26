import type { Metadata } from 'next';
import { FounderNotesView } from '@/components/crm/FounderNotesView';

export const metadata: Metadata = { title: "Founder's notes" };

export default function Page() {
  return <FounderNotesView />;
}
