import type { AgentDefinition } from './agents/agent.types';

export interface RouteDecision {
  agent: AgentDefinition;
  /** Keywords that matched; empty when the fallback was used. */
  matched: string[];
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Keywords found in the message as whole words (a trailing "s" or "es" allowed). */
export function matchedKeywords(agent: AgentDefinition, message: string): string[] {
  const text = message.toLowerCase();
  return agent.routing.keywords.filter((k) => new RegExp(`(^|[^a-z0-9])${escape(k)}(e?s)?([^a-z0-9]|$)`).test(text));
}

/**
 * Picks the agent for a message from the agents the user may use: the most keyword matches wins, ties go to the
 * earlier agent; with no match, the first fallback agent, else the first agent. Deterministic, with no model call.
 * Returns undefined only when there are no candidates.
 */
export function routeMessage(message: string, candidates: AgentDefinition[]): RouteDecision | undefined {
  if (candidates.length === 0) return undefined;
  let best: RouteDecision | undefined;
  for (const agent of candidates) {
    const matched = matchedKeywords(agent, message);
    if (matched.length > 0 && (!best || matched.length > best.matched.length)) best = { agent, matched };
  }
  return best ?? { agent: candidates.find((a) => a.routing.fallback) ?? candidates[0], matched: [] };
}
