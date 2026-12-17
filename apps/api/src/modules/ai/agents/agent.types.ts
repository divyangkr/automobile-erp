import type { AiTier, ErpModuleKey, Permission } from '@erp/shared-types';

/** read: may only use tools that read. write: may also use tools that change records (still within the user's own permissions). */
export type AgentPermissionLevel = 'read' | 'write';

/**
 * One specialised agent. Everything that makes agents differ lives here, so a new agent is a new definition in
 * agents/index.ts and nothing else.
 */
export interface AgentDefinition {
  /** Stable key, e.g. "sales". Lower case letters, digits and hyphens. */
  id: string;
  name: string;
  /** One line: what the agent is, e.g. "Helps sales executives with leads, quotations and bookings". */
  role: string;
  /** A few sentences for people choosing an agent. */
  description: string;
  /** System instructions sent to the model on every request. */
  instructions: string;
  /** ERP areas the agent may work with. Every tool must belong to one of them. */
  modules: ErpModuleKey[];
  /** Tool names from the tool catalogue. */
  tools: string[];
  permissionLevel: AgentPermissionLevel;
  /** A user needs every one of these to use the agent. */
  requiredPermissions: Permission[];
  routing: {
    /** Words and phrases that point a message to this agent (lower case). */
    keywords: string[];
    /** Chosen when no keyword matches (among the agents the user may use). */
    fallback?: boolean;
  };
  /** The model that answers by default: small for lookups and short answers, medium for drafts and summaries. */
  tier: AiTier;
  maxOutputTokens: number;
  effort: 'low' | 'medium' | 'high';
}

/** The part of an agent the orchestrator needs to call the model (the AI-1 test agent has only this). */
export type RunnableAgent = Pick<AgentDefinition, 'id' | 'instructions' | 'tier' | 'maxOutputTokens' | 'effort'>;
