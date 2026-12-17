import type { Metadata } from 'next';
import { InventoryOverview } from '@/components/inventory/InventoryOverview';

export const metadata: Metadata = { title: 'Inventory' };

export default function InventoryPage() {
  return <InventoryOverview />;
}
