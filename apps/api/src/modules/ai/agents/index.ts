import type { AgentDefinition } from './agent.types';
import { CUSTOMER_ENGAGEMENT_AGENT } from './customer-engagement.agent';
import { FINANCE_AGENT } from './finance.agent';
import { MANAGEMENT_AGENT } from './management.agent';
import { SALES_AGENT } from './sales.agent';

/**
 * The agents the registry loads at startup, in routing order (earlier wins a tie).
 * To add an agent: write its definition in a new file and add it here. The orchestrator does not change.
 */
export const ERP_AGENTS: readonly AgentDefinition[] = [SALES_AGENT, CUSTOMER_ENGAGEMENT_AGENT, FINANCE_AGENT, MANAGEMENT_AGENT];

/** Nest injection token for the list above. */
export const AI_AGENTS = Symbol('AI_AGENTS');
