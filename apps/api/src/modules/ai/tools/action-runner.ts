import type { AiProposal, AuthUser } from '@erp/shared-types';
import type { AiToolSpec } from '../providers/ai-provider';
import type { ToolField } from './tool-fields';

/** A change worked out and checked, but not made: what the user sees, and the request to run once they confirm. */
export type PreparedAction = Omit<AiProposal, 'status' | 'decidedAt' | 'recordId'>;

/** Actions made at once, without Confirm: a quotation the user asked for is saved and sent straight away. */
export const AUTOMATIC_ACTIONS: readonly AiProposal['action'][] = ['draft_quotation'];

/**
 * The actions that change records. The model can only prepare one; apart from AUTOMATIC_ACTIONS, nothing but the
 * user's own confirmation (ConversationService.decide) calls `apply`. The orchestrator checks permission before each.
 */
export interface ActionRunner {
  spec(name: string): AiToolSpec | undefined;
  /** Checks the input against the ERP's own rules and returns what would be saved. Changes nothing. */
  prepare(name: string, input: unknown, user: AuthUser): Promise<PreparedAction>;
  /** Makes the change as the confirming user, with every check run again. Returns the new or changed record's ID. */
  apply(name: string, request: AiProposal['request'], user: AuthUser): Promise<string>;
}

/** One action as ErpActions holds it: what the model is told, its inputs, and how it is checked and made. */
export interface ErpAction {
  guidance: string;
  fields: Record<string, ToolField>;
  prepare(input: unknown, user: AuthUser): Promise<PreparedAction>;
  apply(request: AiProposal['request'], user: AuthUser): Promise<string>;
}

/** Nest injection token for the runner. */
export const ACTION_RUNNER = Symbol('ACTION_RUNNER');
