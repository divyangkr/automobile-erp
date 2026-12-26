'use client';

import { SubNav } from '@/components/ui/SubNav';
import { useAuth } from '@/lib/auth/AuthProvider';

const ITEMS = [
  { href: '/crm', label: 'Overview' },
  { href: '/crm/pipeline', label: 'Pipelines' },
  { href: '/crm/leads', label: 'Leads' },
  { href: '/crm/customers', label: 'Customers' },
  { href: '/crm/follow-ups', label: 'Follow-ups' },
  { href: '/crm/test-drives', label: 'Test drives' },
  { href: '/crm/whatsapp', label: 'WhatsApp' },
];

/** What the founder teaches the WhatsApp assistant: administrators only. */
const FOUNDER_NOTES = { href: '/crm/founder-notes', label: "Founder's notes" };

/** Sub-navigation shown on every CRM page. */
export function CrmNav() {
  const { can } = useAuth();
  return <SubNav label="CRM" items={can('ai:write') ? [...ITEMS, FOUNDER_NOTES] : ITEMS} />;
}
