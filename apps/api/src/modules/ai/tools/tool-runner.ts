import type { Permission } from '@erp/shared-types';
import type { AiToolSpec } from '../providers/ai-provider';

/**
 * Runs the built tools. The orchestrator checks permission (agent.policy.ts) before every run(); a tool listed in the
 * catalogue but not built has no spec, so it is never offered to the model.
 */
export interface ToolRunner {
  /** What the model is told about a tool, or undefined when it is not built. */
  spec(name: string): AiToolSpec | undefined;
  /** Checks the input and runs the tool. The result goes to the AI provider, so it holds only what an answer needs.
   * `permissions` are the user's: a summary across modules leaves out the parts they may not read. */
  run(name: string, input: unknown, permissions: readonly Permission[]): Promise<unknown>;
}

/** Nest injection token for the runner. */
export const TOOL_RUNNER = Symbol('TOOL_RUNNER');
