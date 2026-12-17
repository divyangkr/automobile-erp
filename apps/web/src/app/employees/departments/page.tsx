import type { Metadata } from 'next';
import { DepartmentsView } from '@/components/employees/DepartmentsView';

export const metadata: Metadata = { title: 'Departments' };

export default function Page() {
  return <DepartmentsView />;
}
