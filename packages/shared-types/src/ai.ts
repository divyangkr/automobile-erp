import type { CreateFollowUpRequest, CreateLeadRequest } from './crm';
import type { CreateInvoiceRequest } from './finance';
import type { ErpModuleKey } from './modules';
import type { BaseRecord, IsoDateTime } from './records';
import type {
  AllotNumberRequest,
  CreateRegistrationRequest,
  CustomerUpdateKind,
  RecordRcRequest,
  RegistrationDecisionRequest,
  RegistrationDocument,
  SubmitRegistrationRequest,
  UpdateRegistrationRequest,
} from './registrations';
import type { CompleteDeliveryRequest, ConvertQuotationRequest, CreateQuotationRequest, RecordPaymentRequest, UpdateDeliveryRequest } from './sales';

/** AI foundation (AI-1): a test agent behind a provider interface. Credentials stay in the API. */

/** Body of POST /api/ai/test-agent. */
export interface AiTestRequest {
  /** 1 to 4,000 characters. */
  message: string;
}

/** Why the model stopped: finished, ran out of room, declined, or anything else. */
export type AiStopReason = 'complete' | 'max_tokens' | 'refused' | 'other';

/** An agent's answer to one message. */
export interface AiReply {
  agent: string;
  reply: string;
  provider: string;
  model: string;
  stopReason: AiStopReason;
  /** All model calls for this answer together. */
  usage: { inputTokens: number; outputTokens: number };
  /** ERP lookups made for this answer, by tool name in order. Absent when there were none. */
  lookups?: string[];
  durationMs: number;
}

/** Which model answers: small for quick, simple questions; medium for drafts, summaries and customers. */
export type AiTier = 'small' | 'medium';

/** The model name behind each tier. */
export type AiModels = Record<AiTier, string>;

/** GET /api/ai/status: whether a provider is set up. Never includes the key. */
export interface AiStatus {
  provider: string;
  models: AiModels;
  configured: boolean;
}

// ---------------------------------------------------------------- AI-2: agents

/** An agent as the signed-in user sees it: only agents they may use, and only the actions open to them. */
export interface AgentSummary {
  id: string;
  name: string;
  role: string;
  description: string;
  modules: ErpModuleKey[];
  permissionLevel: 'read' | 'write';
  /** Actions this agent may take for this user (read ones run at once; write ones are prepared for the user to confirm). */
  actions: { name: string; description: string; access: 'read' | 'write' }[];
}

/** Body of POST /api/ai/chat. Without agentId the orchestrator picks the agent. */
export interface AiChatRequest {
  /** 1 to 4,000 characters. */
  message: string;
  agentId?: string;
}

/** How the agent was chosen. */
export interface AiRouting {
  mode: 'chosen' | 'auto';
  agentId: string;
  agentName: string;
  /** e.g. "Matched invoice, gst". */
  reason: string;
}

export interface AiChatReply extends AiReply {
  routing: AiRouting;
}

// ---------------------------------------------------------------- AI-9: changes the user confirms

/** A change an agent prepared. Nothing is saved until the user confirms it. */
/** A payment the assistant prepared: the booking it is for, and the payment as Sales records it. */
export interface AiPaymentRequest extends RecordPaymentRequest {
  bookingId: string;
}

/** One step of a vehicle registration, as the RTO screens make it. */
export type AiRegistrationStep =
  | 'start'
  | 'documents'
  | 'insurance'
  | 'fees_paid'
  | 'submit'
  | 'rto_response'
  | 'number'
  | 'rc_generated'
  | 'rc_received'
  | 'customer_told';

/** One registration step and its request. */
export interface AiRegistrationStepRequest {
  step: AiRegistrationStep;
  start?: CreateRegistrationRequest;
  /** "all": whatever is still open when it is saved. */
  documents?: RegistrationDocument[] | 'all';
  details?: Partial<UpdateRegistrationRequest>;
  submit?: SubmitRegistrationRequest;
  decision?: RegistrationDecisionRequest;
  number?: AllotNumberRequest;
  rc?: RecordRcRequest;
  told?: CustomerUpdateKind;
}

/** Registration steps the assistant prepared, saved in order on one confirmation. No registration yet when the first is "start". */
export interface AiRegistrationRequest {
  registrationId?: string;
  steps: AiRegistrationStepRequest[];
}

/** An accepted quotation booked (marked accepted first when the customer said yes to a draft or sent one). */
export interface AiBookingRequest {
  quotationId: string;
  markAccepted: boolean;
  convert: ConvertQuotationRequest;
}

export interface AiAllocationRequest {
  bookingId: string;
  vehicleId: string;
}

/** The handover, with any delivery checks still to tick saved first. */
export interface AiDeliveryRequest {
  bookingId: string;
  checks?: UpdateDeliveryRequest;
  deliver: CompleteDeliveryRequest;
}

/** A WhatsApp message to a lead or customer, sent as shown once confirmed. */
export interface AiWhatsAppRequest {
  leadId?: string;
  customerId?: string;
  text: string;
}

export type AiAction =
  | 'add_lead'
  | 'send_whatsapp'
  | 'schedule_follow_up'
  | 'draft_quotation'
  | 'create_booking'
  | 'allocate_vehicle'
  | 'record_payment'
  | 'issue_invoice'
  | 'mark_delivered'
  | 'update_registration';

export interface AiProposal {
  action: AiAction;
  /** e.g. "New lead". */
  title: string;
  /** What would be saved, as shown to the user. */
  fields: { label: string; value: string }[];
  /** Things to check first, e.g. an open lead on the same number. */
  warnings: string[];
  /** What is sent to CRM or Sales on confirmation. */
  request:
    | CreateLeadRequest
    | CreateFollowUpRequest
    | AiWhatsAppRequest
    | CreateQuotationRequest
    | AiBookingRequest
    | AiAllocationRequest
    | AiPaymentRequest
    | CreateInvoiceRequest
    | AiDeliveryRequest
    | AiRegistrationRequest;
  /** replaced: the agent prepared another one after it. */
  status: 'pending' | 'confirmed' | 'cancelled' | 'replaced';
  decidedAt?: IsoDateTime;
  /** The record made or changed: lead, customer (follow-up), quotation, booking, invoice, registration or WhatsApp conversation. */
  recordId?: string;
}

// ---------------------------------------------------------------- AI-3: conversations

/** Where a conversation takes place. `whatsapp` is reserved for the WhatsApp integration (not built yet). */
export type ConversationChannel = 'erp' | 'whatsapp';

/** active: open for messages. ended: closed by the user or on reaching the message limit. expired: idle too long. */
export type ConversationStatus = 'active' | 'ended' | 'expired';

export interface ConversationMessage {
  id: string;
  /** user: the ERP user or the WhatsApp customer. assistant: the reply side (see `author`). */
  role: 'user' | 'assistant';
  /** Who wrote a reply: the agent (when absent), a staff member after a handover, or a fixed system notice. */
  author?: 'agent' | 'staff' | 'system';
  /** The staff member's user ID, for staff replies. */
  sentBy?: string;
  text: string;
  at: IsoDateTime;
  /** Assistant messages: the model that wrote it, why it stopped and the tokens used. */
  model?: string;
  stopReason?: AiStopReason;
  usage?: { inputTokens: number; outputTokens: number };
  /** Assistant messages: a change prepared for the user to confirm or cancel. */
  proposal?: AiProposal;
  /** Customer channels: the founder's notes the agent read before this reply. */
  notesUsed?: NoteUsed[];
}

/** A conversation with one agent. Stored in ai-conversations.json; IDs are random ("CNV-" + UUID). */
export interface Conversation extends BaseRecord {
  agentId: string;
  channel: ConversationChannel;
  status: ConversationStatus;
  /** The signed-in ERP user who owns it (ERP channel). Only they can read or continue it. */
  userId?: string;
  /** WhatsApp conversations: the customer's number, E.164 ("+919876501001"). They have no userId. */
  contact?: string;
  /** Set while staff answer instead of the agent (WhatsApp). */
  handover?: ConversationHandover;
  /** CRM records the conversation is about, when known. */
  customerId?: string;
  leadId?: string;
  /** The first message, shortened. */
  title: string;
  lastActivityAt: IsoDateTime;
  /** When it expires if nothing more is said. */
  expiresAt: IsoDateTime;
  endedAt?: IsoDateTime;
  endReason?: 'user' | 'expired' | 'limit';
  messages: ConversationMessage[];
}

/** requested: the customer asked for a person. ai_unavailable: the agent could not answer. staff: a staff member took over. */
export interface ConversationHandover {
  since: IsoDateTime;
  reason: 'requested' | 'ai_unavailable' | 'staff';
  byUserId?: string;
}

/** A conversation without its messages, for lists. */
export type ConversationSummary = Omit<Conversation, 'messages'> & { messageCount: number; agentName: string };

/** POST /api/ai/conversations. Without a message, agentId is required; without agentId, the first message picks the agent. */
export interface CreateConversationRequest {
  agentId?: string;
  message?: string;
  customerId?: string;
  leadId?: string;
}

/** POST /api/ai/conversations/:id/messages. */
export interface ConversationMessageRequest {
  message: string;
}

/** What creating (with a message) or messaging returns. */
export interface ConversationTurn {
  conversation: ConversationSummary;
  /** The agent's answer; absent when a conversation was created without a message. */
  reply?: ConversationMessage;
  routing?: AiRouting;
  /** True when older messages were left out of what the model saw, to fit its context. */
  historyTrimmed?: boolean;
}

/** While an answer is being prepared. A "lookup" also means any text so far was not the answer: clear it. */
export type AnswerProgress = { type: 'lookup'; tools: string[] } | { type: 'text'; text: string };

/** One line of a streamed answer (Accept: application/x-ndjson). Ends with "done" or "error"; "done" holds the full, stored answer. */
export type ConversationStreamEvent = AnswerProgress | { type: 'done'; data: ConversationTurn } | { type: 'error'; statusCode: number; message: string };

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
}

// ---------------------------------------------------------------- founder's notes

/** core: always read (how the founder thinks and talks). advice: picked by meaning. example: how the founder answered a customer. */
export type FounderNoteKind = 'core' | 'advice' | 'example';

/** Something the founder taught the assistant. Stored in founder-notes.json ("FN-"). */
export interface FounderNote extends BaseRecord {
  kind: FounderNoteKind;
  title: string;
  /** The advice, or for an example the founder's answer. */
  text: string;
  /** Examples: what the customer said. */
  question?: string;
  /** Examples made from a WhatsApp chat. */
  conversationId?: string;
}

export interface CreateFounderNoteRequest {
  kind: FounderNoteKind;
  title: string;
  text: string;
  question?: string;
  conversationId?: string;
}

export interface UpdateFounderNoteRequest {
  title?: string;
  text?: string;
  question?: string;
}

export interface FounderNoteSearch {
  text: string;
}

/** A note named by its ID and title. */
export interface NoteUsed {
  id: string;
  title: string;
}

/** How well a note matches a question; `picked` when it would go to the assistant. */
export interface FounderNoteMatch {
  note: NoteUsed;
  kind: FounderNoteKind;
  score: number;
  picked: boolean;
}

export interface FounderNoteSearchResult {
  /** False when notes cannot be searched (no embeddings): then they go in order, as many as fit. */
  searched: boolean;
  matches: FounderNoteMatch[];
  /** Always read. */
  core: NoteUsed[];
}
