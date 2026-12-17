import type { WhatsAppConversationSummary } from '@erp/shared-types';
import type { BadgeTone } from '@/components/ui/Badge';

/** "+919876501001" → "+91 98765 01001". */
export function whatsAppNumber(e164: string | undefined): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164 ?? '');
  return m ? `+91 ${m[1]} ${m[2]}` : (e164 ?? 'Unknown number');
}

export function chatName(chat: Pick<WhatsAppConversationSummary, 'contactName' | 'contact'>): string {
  return chat.contactName ?? whatsAppNumber(chat.contact);
}

/** Date and time in India, e.g. "18 Dec, 2:05 pm". */
export function chatTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export type ChatState = 'reply' | 'staff' | 'ai' | 'closed';

export function chatState(chat: Pick<WhatsAppConversationSummary, 'status' | 'needsReply' | 'handover'>): ChatState {
  if (chat.status !== 'active') return 'closed';
  if (chat.needsReply) return 'reply';
  return chat.handover ? 'staff' : 'ai';
}

export const CHAT_STATE: Record<ChatState, { label: string; tone: BadgeTone }> = {
  reply: { label: 'Needs reply', tone: 'danger' },
  staff: { label: 'With staff', tone: 'warning' },
  ai: { label: 'AI answering', tone: 'info' },
  closed: { label: 'Closed', tone: 'neutral' },
};

export const FROM_LABEL: Record<'customer' | 'agent' | 'staff' | 'system', string> = {
  customer: 'Customer',
  agent: 'AI',
  staff: 'Staff',
  system: 'Notice',
};
