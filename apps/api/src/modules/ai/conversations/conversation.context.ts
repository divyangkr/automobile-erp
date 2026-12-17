import type { AiProposal, ConversationMessage } from '@erp/shared-types';
import type { AiTurn } from '../providers/ai-provider';

/** How much history the model sees: at most this many earlier messages and characters. The newest are kept. */
export const CONTEXT_LIMITS = { messages: 20, characters: 24_000 };

/** Added to the instructions when older messages were left out. */
export const TRIMMED_NOTE =
  'Earlier messages in this conversation were left out to keep it short. If the user refers to something you cannot see, ask them to repeat it.';

const OUTCOME: Record<AiProposal['status'], string> = {
  pending: 'not confirmed yet',
  confirmed: 'confirmed and saved',
  cancelled: 'cancelled by the user',
  replaced: 'replaced by a later one',
};

/** The message, plus the change it prepared and what became of it, which the model must know to carry on. */
function textOf(message: ConversationMessage): string {
  const p = message.proposal;
  if (!p) return message.text;
  const details = p.fields.map((f) => `${f.label}: ${f.value}`).join('; ');
  return `${message.text}\n\n[Card shown: ${p.title}. ${details}. Status: ${OUTCOME[p.status]}${p.recordId ? ` as ${p.recordId}` : ''}.]`;
}

/**
 * The turns to send for a new message: the latest history that fits the limits, then the message. The first turn
 * is always the user's (the API needs that), so a leading assistant message is dropped too. Messages in a row from
 * the same side (e.g. several customer messages during a handover) are joined into one turn.
 */
export function buildTurns(
  history: readonly ConversationMessage[],
  message: string,
  limits = CONTEXT_LIMITS,
): { turns: AiTurn[]; trimmed: boolean } {
  const kept: ConversationMessage[] = [];
  let characters = message.length;
  for (let i = history.length - 1; i >= 0 && kept.length < limits.messages; i--) {
    characters += textOf(history[i]).length;
    if (characters > limits.characters) break;
    kept.unshift(history[i]);
  }
  while (kept.length > 0 && kept[0].role !== 'user') kept.shift();
  const turns: AiTurn[] = [];
  for (const turn of [...kept.map((m) => ({ role: m.role, text: textOf(m) })), { role: 'user' as const, text: message }]) {
    const last = turns.at(-1);
    if (last && last.role === turn.role) last.text = `${last.text}\n\n${turn.text}`;
    else turns.push({ ...turn });
  }
  return { turns, trimmed: kept.length < history.length };
}
