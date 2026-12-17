import type { WhatsAppMessageStatus } from '@erp/shared-types';

/** Reading Twilio's webhook fields, and the WhatsApp messaging rules that need no state. */

export interface InboundWhatsApp {
  sid: string;
  /** E.164, without "whatsapp:". */
  contact: string;
  text: string;
  /** The sender's WhatsApp profile name, when Twilio gives it. */
  profileName?: string;
  /** text: has text to answer (attachments alongside it are ignored). unsupported: media only, location, etc. */
  kind: 'text' | 'unsupported';
}

const MESSAGE_SID = /^(SM|MM)[0-9a-fA-F]{32}$/;
const WHATSAPP_FROM = /^whatsapp:(\+[1-9]\d{6,14})$/;

/** The parts of an incoming-message webhook we use; undefined when it is not a WhatsApp message. */
export function parseInbound(params: Record<string, string>): InboundWhatsApp | undefined {
  const sid = params.MessageSid ?? params.SmsMessageSid;
  const from = WHATSAPP_FROM.exec(params.From ?? '');
  if (!sid || !MESSAGE_SID.test(sid) || !from) return undefined;
  const text = (params.Body ?? '').trim();
  const profileName = params.ProfileName?.trim();
  return { sid, contact: from[1], text, kind: text ? 'text' : 'unsupported', ...(profileName ? { profileName } : {}) };
}

/** Twilio's delivery statuses, as kept in the log. Unknown ones are ignored. */
const STATUS: Record<string, WhatsAppMessageStatus> = {
  accepted: 'queued',
  scheduled: 'queued',
  queued: 'queued',
  sending: 'queued',
  sent: 'sent',
  delivered: 'delivered',
  read: 'read',
  undelivered: 'undelivered',
  failed: 'failed',
  canceled: 'failed',
};
const RANK: Partial<Record<WhatsAppMessageStatus, number>> = { queued: 1, sent: 2, delivered: 3, read: 4, undelivered: 5, failed: 5 };

export interface StatusUpdate {
  sid: string;
  status: WhatsAppMessageStatus;
  errorCode?: string;
  errorMessage?: string;
}

export function parseStatus(params: Record<string, string>): StatusUpdate | undefined {
  const sid = params.MessageSid ?? params.SmsSid;
  const status = STATUS[(params.MessageStatus ?? params.SmsStatus ?? '').toLowerCase()];
  if (!sid || !MESSAGE_SID.test(sid) || !status) return undefined;
  return { sid, status, errorCode: params.ErrorCode || undefined, errorMessage: params.ErrorMessage || undefined };
}

/** Callbacks can arrive out of order (e.g. "delivered" after "read"): a status only ever moves forward. */
export function isLaterStatus(next: WhatsAppMessageStatus, current: WhatsAppMessageStatus): boolean {
  return (RANK[next] ?? 0) > (RANK[current] ?? 0);
}

/** "Talk to a person" and similar: the conversation goes to staff. */
const WANTS_PERSON =
  /\b(human|real person|live (?:person|agent)|(?:speak|talk|chat) (?:to|with) (?:a |an |the |your |some )?(?:person|someone|human|staff|team|executive|representative|manager|agent)|call me(?: back)?)\b/i;

export function wantsPerson(text: string): boolean {
  return WANTS_PERSON.test(text);
}

/** Twilio accepts at most 1,600 characters per WhatsApp message body. */
export const MAX_BODY = 1600;

/** Turns chat-panel Markdown that slipped through into WhatsApp's own: **bold** → *bold*, "### Heading" → *Heading*. */
export function toWhatsAppText(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '*$1*').replace(/^#{1,6}\s+(.+)$/gm, '*$1*');
}

/** Splits a long reply into messages, at paragraph, then sentence, then word breaks. */
export function splitForWhatsApp(text: string, max = MAX_BODY): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    const cut = [window.lastIndexOf('\n\n'), window.lastIndexOf('. ') + 1, window.lastIndexOf(' ')].find((i) => i > max / 2) ?? max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Fixed replies. */
export const NOTICES = {
  unsupported: 'Sorry, I can only read text messages at the moment. Please type your question.',
  handover: 'Thank you. A member of our team will reply here shortly.',
  unavailable: 'Sorry, I cannot answer just now. A member of our team will reply here shortly.',
};

/** "+91******1001": numbers in logs are masked. */
export function maskNumber(e164: string): string {
  return e164.length > 7 ? `${e164.slice(0, 3)}${'*'.repeat(e164.length - 7)}${e164.slice(-4)}` : '****';
}

/** The 24-hour customer-service window: free text is allowed until 24 hours after the customer's last message. */
export const SERVICE_WINDOW_MS = 24 * 60 * 60_000;
