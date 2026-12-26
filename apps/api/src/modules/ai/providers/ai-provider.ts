import type { AiModels, AiStopReason, AiTier } from '@erp/shared-types';

/**
 * What every AI provider offers the orchestrator. The orchestrator and agents use only these types, so another
 * provider (another vendor, or a local model) is a new class here, not a change elsewhere.
 */
export interface AiTurn {
  role: 'user' | 'assistant';
  text: string;
}

/** A tool the model may call. The provider only passes the call on; the orchestrator checks and runs it. */
export interface AiToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the input: every property required (optional ones nullable), no additional properties. */
  parameters: { type: 'object'; properties: Record<string, unknown>; required: string[]; additionalProperties: false };
}

export interface AiToolCall {
  id: string;
  name: string;
  /** As the model sent it: check it before use. */
  input: unknown;
}

/** One round of tool calls already made for this answer. */
export interface AiToolStep {
  /** The provider's own record of the round (AiResult.continuation), handed back unchanged. */
  continuation: unknown;
  results: { id: string; output: string; failed?: boolean }[];
}

export interface AiRequest {
  /** Which of the provider's models answers. */
  tier: AiTier;
  /** The agent's fixed instructions (system prompt). */
  instructions: string;
  /** The conversation so far, oldest first, ending with the user's message. */
  turns: AiTurn[];
  /** Tools the model may call for this answer. */
  tools?: AiToolSpec[];
  /** Earlier rounds of tool calls for this answer, oldest first. */
  steps?: AiToolStep[];
  /** True to make the model answer now, without calling more tools. */
  answerNow?: boolean;
  /** Upper limit on the reply's length, in tokens. */
  maxOutputTokens: number;
  /** How much thinking the model may do; providers without the idea ignore it. */
  effort?: 'low' | 'medium' | 'high';
}

export interface AiResult {
  text: string;
  /** The model that answered (it can differ from the one asked for, e.g. after a fallback). */
  model: string;
  stopReason: AiStopReason;
  usage: { inputTokens: number; outputTokens: number };
  /** Set when the model wants tools run before it answers: send the results back with `continuation` in a step. */
  toolCalls?: AiToolCall[];
  continuation?: unknown;
}

export interface AiProvider {
  /** e.g. "openai". */
  readonly name: string;
  /** The setting that holds its key, named in "not set up" messages, e.g. "OPENAI_API_KEY". */
  readonly keyName: string;
  /** The model each tier's requests go to. */
  readonly models: AiModels;
  /** False when credentials are missing: calling generate() would fail. */
  isConfigured(): boolean;
  /** `onText` gets the reply's text in pieces as it is written; a provider that cannot stream ignores it. The result is the same. */
  generate(request: AiRequest, signal?: AbortSignal, onText?: (text: string) => void): Promise<AiResult>;
  /** Embeddings: one vector per text, for search by meaning. Providers without them leave it out. */
  embed?(texts: string[]): Promise<number[][]>;
}

/** Nest injection token for the configured provider. */
export const AI_PROVIDER = Symbol('AI_PROVIDER');

/** Provider failures in provider-neutral terms; the orchestrator turns each kind into an HTTP status. */
export type AiErrorKind =
  | 'not_configured' // no credentials set
  | 'auth' // credentials rejected
  | 'rate_limited' // too many requests: waiting helps
  | 'out_of_credit' // the provider account has no credit: waiting does not help
  | 'timeout'
  | 'unavailable' // network failure or provider outage
  | 'invalid_request'; // the provider rejected what we sent (a bug on our side)

export class AiProviderError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    message: string,
    /** The provider's status code, when there was one. */
    readonly status?: number,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}
