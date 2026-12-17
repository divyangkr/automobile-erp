import type { ReactNode } from 'react';
import { CrmNav } from '@/components/crm/CrmNav';

export default function CrmLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CrmNav />
      {children}
    </>
  );
}
