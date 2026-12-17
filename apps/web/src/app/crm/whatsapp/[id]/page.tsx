import type { Metadata } from 'next';
import { WhatsAppChat } from '@/components/crm/WhatsAppChat';

export const metadata: Metadata = { title: 'WhatsApp chat' };

export default async function WhatsAppChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WhatsAppChat key={id} id={decodeURIComponent(id)} />;
}
