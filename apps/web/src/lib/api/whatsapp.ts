import type { ApiListResponse, ApiResponse, QuotationForWhatsApp, QuotationView, WhatsAppConversationDetail, WhatsAppConversationSummary } from '@erp/shared-types';
import { apiGet, apiPost } from './client';

/** WhatsApp conversations for staff (/api/whatsapp/conversations). */

export async function listWhatsAppChats(signal?: AbortSignal): Promise<WhatsAppConversationSummary[]> {
  return (await apiGet<ApiListResponse<WhatsAppConversationSummary>>('/whatsapp/conversations', { signal })).data;
}

export async function getWhatsAppChat(id: string, signal?: AbortSignal): Promise<WhatsAppConversationDetail> {
  return (await apiGet<ApiResponse<WhatsAppConversationDetail>>(`/whatsapp/conversations/${encodeURIComponent(id)}`, { signal })).data;
}

/** A staff reply; it also takes the chat over from the AI. Only inside the 24-hour window. */
export async function replyOnWhatsApp(id: string, message: string): Promise<WhatsAppConversationDetail> {
  return (await apiPost<ApiResponse<WhatsAppConversationDetail>>(`/whatsapp/conversations/${encodeURIComponent(id)}/reply`, { message })).data;
}

export async function getQuotationForWhatsApp(id: string, signal?: AbortSignal): Promise<QuotationForWhatsApp> {
  return (await apiGet<ApiResponse<QuotationForWhatsApp>>(`/whatsapp/quotations/${encodeURIComponent(id)}`, { signal })).data;
}

/** Sends the quotation to its customer or lead; a draft becomes sent. */
export async function sendQuotationOnWhatsApp(id: string): Promise<QuotationView> {
  return (await apiPost<ApiResponse<QuotationView>>(`/whatsapp/quotations/${encodeURIComponent(id)}/send`)).data;
}

/** Staff take over (the AI stops answering) or hand the chat back to the AI. */
export async function setWhatsAppHandover(id: string, takeOver: boolean): Promise<WhatsAppConversationDetail> {
  return (await apiPost<ApiResponse<WhatsAppConversationDetail>>(`/whatsapp/conversations/${encodeURIComponent(id)}/${takeOver ? 'handover' : 'resume'}`)).data;
}
