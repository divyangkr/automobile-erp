import type { AnswerProgress, ApiListResponse, ApiResponse, ConversationDetail, ConversationMessage, ConversationStreamEvent, ConversationSummary, ConversationTurn } from '@erp/shared-types';
import { ApiError, apiGet, apiPost } from './client';

/** Conversations with the AI assistants: /api/ai/conversations. The API keeps the history and checks permissions. */

/** An answer can take several model calls and lookups. */
const ANSWER_TIMEOUT_MS = 120_000;

type OnProgress = (progress: AnswerProgress) => void;

/** Posts a question and reports the answer as it is written. Resolves with the complete answer. */
async function answer(url: string, body: object, onProgress: OnProgress): Promise<ConversationTurn> {
  let turn: ConversationTurn | undefined;
  const whole = await apiPost<ApiResponse<ConversationTurn> | undefined>(url, body, {
    timeoutMs: ANSWER_TIMEOUT_MS,
    onEvent: (line) => {
      const event = line as ConversationStreamEvent;
      if (event.type === 'done') turn = event.data;
      else if (event.type === 'error') throw new ApiError(event.message, event.statusCode);
      else onProgress(event);
    },
  });
  const result = turn ?? whole?.data;
  if (!result) throw new ApiError('The answer was cut off. Please try again.', 0);
  return result;
}

const path = (id: string) => `/ai/conversations/${encodeURIComponent(id)}`;

/** The user's own conversations, most recent first. */
export async function listConversations(signal?: AbortSignal): Promise<ConversationSummary[]> {
  return (await apiGet<ApiListResponse<ConversationSummary>>('/ai/conversations', { signal })).data;
}

export async function getConversation(id: string, signal?: AbortSignal): Promise<ConversationDetail> {
  return (await apiGet<ApiResponse<ConversationDetail>>(path(id), { signal })).data;
}

export async function startConversation(agentId: string, message: string, onProgress: OnProgress): Promise<ConversationTurn> {
  return answer('/ai/conversations', { agentId, message }, onProgress);
}

export async function sendMessage(id: string, message: string, onProgress: OnProgress): Promise<ConversationTurn> {
  return answer(`${path(id)}/messages`, { message }, onProgress);
}

/** Saves or drops the change prepared in a message. Returns the message with the outcome. */
export async function decideProposal(id: string, messageId: string, confirm: boolean): Promise<ConversationMessage> {
  return (await apiPost<ApiResponse<ConversationMessage>>(`${path(id)}/messages/${encodeURIComponent(messageId)}/${confirm ? 'confirm' : 'cancel'}`)).data;
}

export async function endConversation(id: string): Promise<void> {
  await apiPost(`${path(id)}/end`);
}
