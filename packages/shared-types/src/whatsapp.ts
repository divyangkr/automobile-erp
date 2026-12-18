import type { ConversationDetail, ConversationSummary } from './ai';
import type { BaseRecord, IsoDateTime } from './records';
import type { QuotationStatus } from './sales';

/** GET /api/whatsapp/quotations/:id: a quotation as it would be sent to the customer. */
export interface QuotationForWhatsApp {
  status: QuotationStatus;
  customerName: string;
  phone?: string;
  text: string;
  /** Why it cannot be sent from the dealership's number now; absent when it can. */
  blocked?: string;
}

/**
 * WhatsApp through Twilio (AI-4). Messages themselves are kept in the AI conversation; this log keeps one row per
 * Twilio message for duplicate detection and delivery status. Stored in whatsapp-messages.json.
 */

/** Inbound: received → answered / handed_over / unsupported / failed. Outbound: Twilio's own statuses. */
export type WhatsAppMessageStatus =
  | 'received'
  | 'answered'
  | 'handed_over'
  | 'unsupported'
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'undelivered'
  | 'failed';

export interface WhatsAppMessageLog extends BaseRecord {
  /** Twilio's message SID ("SM…"/"MM…"); empty when Twilio refused to accept an outgoing message. */
  sid: string;
  direction: 'inbound' | 'outbound';
  /** The customer's number, E.164. */
  contact: string;
  /** text: a text message. template: an approved template. unsupported: media, location and the like. notice: a fixed system reply. */
  kind: 'text' | 'template' | 'unsupported' | 'notice';
  status: WhatsAppMessageStatus;
  conversationId?: string;
  /** The conversation message it carries. */
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
}

/** GET /api/whatsapp/status (administrators). Never the token. */
export interface WhatsAppStatus {
  configured: boolean;
  sandbox: boolean;
  /** The WhatsApp sender number, E.164. */
  number: string;
  webhookUrl: string;
  statusCallbackUrl: string;
}

/** The latest message in a WhatsApp conversation, for the inbox. */
export interface WhatsAppLastMessage {
  from: 'customer' | 'agent' | 'staff' | 'system';
  text: string;
  at: IsoDateTime;
}

/** A WhatsApp conversation for staff, with the 24-hour customer-service window. */
export interface WhatsAppConversationSummary extends ConversationSummary {
  /** The lead's or customer's name, when the number is known to CRM. */
  contactName?: string;
  lastMessage?: WhatsAppLastMessage;
  /** Handed over, and the customer wrote after the last real reply (notices aside): someone should answer. */
  needsReply: boolean;
  /** When free-text replies stop being allowed (24 hours after the customer's last message). */
  windowClosesAt?: IsoDateTime;
  windowOpen: boolean;
}

export interface WhatsAppConversationDetail extends ConversationDetail {
  contactName?: string;
  lastMessage?: WhatsAppLastMessage;
  needsReply: boolean;
  windowClosesAt?: IsoDateTime;
  windowOpen: boolean;
  deliveries: WhatsAppMessageLog[];
}

/** POST /api/whatsapp/conversations/:id/reply: a staff reply (inside the 24-hour window only). */
export interface WhatsAppReplyRequest {
  message: string;
}

/** POST /api/whatsapp/conversations/:id/template: an approved template (Twilio Content SID "HX…"), allowed any time. */
export interface WhatsAppTemplateRequest {
  contentSid: string;
  /** Values for the template's {{1}}, {{2}}, … in order. */
  variables?: string[];
}
