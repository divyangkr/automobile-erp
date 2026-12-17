import type { Metadata } from 'next';
import { ProcurementView } from '@/components/inventory/ProcurementView';

export const metadata: Metadata = { title: 'Procurement' };

export default function Page() {
  return <ProcurementView />;
}
