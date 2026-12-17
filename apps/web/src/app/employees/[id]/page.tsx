import type { Metadata } from 'next';
import { EmployeeDetail } from '@/components/employees/EmployeeDetail';

export const metadata: Metadata = { title: 'Employee' };

export default async function EmployeePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  return <EmployeeDetail key={id} id={decodeURIComponent(id)} created={created === '1'} />;
}
