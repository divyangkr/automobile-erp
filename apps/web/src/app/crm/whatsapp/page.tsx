import type { Metadata } from 'next';
import { WhatsAppInbox } from '@/components/crm/WhatsAppInbox';

export const metadata: Metadata = { title: 'WhatsApp' };

export default function WhatsAppPage() {
  return <WhatsAppInbox />;
}
