import type { ReactNode } from 'react';
import { InventoryNav } from '@/components/inventory/InventoryNav';

export default function InventoryLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <InventoryNav />
      {children}
    </>
  );
}
