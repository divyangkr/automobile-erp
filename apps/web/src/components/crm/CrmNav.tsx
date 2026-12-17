'use client';

import { SubNav } from '@/components/ui/SubNav';

const ITEMS = [
  { href: '/crm', label: 'Overview' },
  { href: '/crm/pipeline', label: 'Pipelines' },
  { href: '/crm/leads', label: 'Leads' },
  { href: '/crm/customers', label: 'Customers' },
  { href: '/crm/follow-ups', label: 'Follow-ups' },
  { href: '/crm/test-drives', label: 'Test drives' },
  { href: '/crm/whatsapp', label: 'WhatsApp' },
] as const;

/** Sub-navigation shown on every CRM page. */
export function CrmNav() {
  return <SubNav label="CRM" items={ITEMS} />;
}
