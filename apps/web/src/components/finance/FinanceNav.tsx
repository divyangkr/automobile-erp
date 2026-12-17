'use client';

import { SubNav } from '@/components/ui/SubNav';
import { useAuth } from '@/lib/auth/AuthProvider';

/** Sub-navigation shown on every Finance page. Expenses only for roles that can read them. */
export function FinanceNav() {
  const { can } = useAuth();
  const items = [
    { href: '/finance', label: 'Overview' },
    { href: '/finance/forecast', label: 'Forecast' },
    { href: '/finance/invoices', label: 'Invoices' },
    { href: '/finance/payments', label: 'Payments' },
    ...(can('expenses:read') ? [{ href: '/finance/expenses', label: 'Expenses' }] : []),
    { href: '/finance/gst-rates', label: 'GST rates' },
  ];
  return <SubNav label="Finance" items={items} />;
}
