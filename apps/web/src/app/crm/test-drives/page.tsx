import type { Metadata } from 'next';
import { TestDrivesView } from '@/components/crm/TestDrivesView';

export const metadata: Metadata = { title: 'Test drives' };

export default function TestDrivesPage() {
  return <TestDrivesView />;
}
