import type { ReactNode } from 'react';
import { SalesNav } from '@/components/sales/SalesNav';

export default function SalesLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SalesNav />
      {children}
    </>
  );
}
