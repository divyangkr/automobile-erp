import Anthropic from '@anthropic-ai/sdk';
import type { ConfigType } from '@nestjs/config';
import type { AiModels, AiStopReason } from '@erp/shared-types';
import { aiConfig } from '../ai.config';
import { AiProviderError, type AiProvider, type AiRequest, type AiResult } from './ai-provider';

type CreateParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

/** The one SDK call the provider makes; tests pass a fake. */
export interface ClaudeMessagesApi {
  create(params: CreateParams, options?: { signal?: AbortSignal }): Promise<Anthropic.Beta.BetaMessage>;
}

/** Models that accept the server-side refusal fallback ("default" routes a declined request to a suitable model). */
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-1', 'claude-fable-5-2']);
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** The SDK retries connection errors, 408, 409, 429 and 5xx itself, with backoff. */
const MAX_RETRIES = 2;

/** Claude through the official Anthropic SDK (Messages API). Built by AiModule's factory. */
export class ClaudeProvider implements AiProvider {
  readonly name = 'claude';
  readonly keyName = 'ANTHROPIC_API_KEY';
  readonly models: AiModels;
  private messages?: ClaudeMessagesApi;

  constructor(
    private readonly config: ConfigType<typeof aiConfig>,
    /** For tests: replaces the SDK client. */
    messagesApi?: ClaudeMessagesApi,
  ) {
    this.models = config.models;
    this.messages = messagesApi;
  }

  isConfigured(): boolean {
    return Boolean(this.messages) || this.config.anthropicApiKey !== '';
  }

  async generate(request: AiRequest, signal?: AbortSignal): Promise<AiResult> {
    const model = this.models[request.tier];
    const params: CreateParams = {
      model,
      max_tokens: request.maxOutputTokens,
      system: request.instructions,
      messages: [...request.turns.map((t) => ({ role: t.role, content: t.text })), ...toolMessages(request)],
      ...(request.tools?.length
        ? {
            tools: request.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
            tool_choice: { type: request.answerNow ? ('none' as const) : ('auto' as const) },
          }
        : {}),
      // Thinking is adaptive by default on current models; effort sets how much of it to do.
      ...(request.effort ? { output_config: { effort: request.effort } } : {}),
      ...(FALLBACK_MODELS.has(model) ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
    };

    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await this.client().create(params, { signal });
    } catch (error) {
      throw toProviderError(error);
    }

    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim();
    const usage = message.usage;
    const toolCalls = message.stop_reason === 'tool_use' ? message.content.flatMap((b) => (b.type === 'tool_use' ? [{ id: b.id, name: b.name, input: b.input }] : [])) : [];
    return {
      text,
      model: message.model,
      stopReason: stopReasonOf(message.stop_reason),
      usage: {
        inputTokens: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
        outputTokens: usage.output_tokens,
      },
      ...(toolCalls.length > 0 ? { toolCalls, continuation: message.content } : {}),
    };
  }

  /** Created on first use, so the API starts (and the rest of the ERP works) without a key. */
  private client(): ClaudeMessagesApi {
    if (this.messages) return this.messages;
    if (!this.config.anthropicApiKey) throw new AiProviderError('not_configured', 'ANTHROPIC_API_KEY is not set');
    const sdk = new Anthropic({ apiKey: this.config.anthropicApiKey, timeout: this.config.timeoutMs, maxRetries: MAX_RETRIES });
    this.messages = sdk.beta.messages;
    return this.messages;
  }
}

/** Earlier rounds: what the model returned, unchanged (thinking included), then the result of each call. */
function toolMessages(request: AiRequest): Anthropic.Beta.Messages.BetaMessageParam[] {
  return (request.steps ?? []).flatMap((step) => [
    { role: 'assistant' as const, content: step.continuation as Anthropic.Beta.Messages.BetaContentBlockParam[] },
    {
      role: 'user' as const,
      content: step.results.map((r) => ({ type: 'tool_result' as const, tool_use_id: r.id, content: r.output, ...(r.failed ? { is_error: true } : {}) })),
    },
  ]);
}

function stopReasonOf(reason: Anthropic.Beta.BetaStopReason | null): AiStopReason {
  switch (reason) {
    case 'end_turn':
    case 'stop_sequence':
      return 'complete';
    case 'max_tokens':
    case 'model_context_window_exceeded':
      return 'max_tokens';
    case 'refusal':
      return 'refused';
    default:
      return 'other';
  }
}

/** SDK errors in provider-neutral terms. Messages never include the key (the SDK does not echo it). */
export function toProviderError(error: unknown): AiProviderError {
  if (error instanceof AiProviderError) return error;
  if (error instanceof Anthropic.APIConnectionTimeoutError) return new AiProviderError('timeout', 'Claude did not answer in time');
  if (error instanceof Anthropic.APIUserAbortError) return new AiProviderError('timeout', 'The request was cancelled');
  if (error instanceof Anthropic.APIConnectionError) return new AiProviderError('unavailable', 'Could not reach Claude');
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new AiProviderError('auth', 'Claude rejected the API key', error.status);
  }
  if (error instanceof Anthropic.RateLimitError) return new AiProviderError('rate_limited', 'Claude is rate-limiting requests', 429);
  if (error instanceof Anthropic.BadRequestError || error instanceof Anthropic.NotFoundError || error instanceof Anthropic.UnprocessableEntityError) {
    return new AiProviderError('invalid_request', `Claude rejected the request: ${error.message}`, error.status);
  }
  if (error instanceof Anthropic.APIError) {
    return new AiProviderError('unavailable', `Claude returned an error (${error.status ?? 'no status'})`, error.status ?? undefined);
  }
  return new AiProviderError('unavailable', error instanceof Error ? error.message : 'Unknown error calling Claude');
}
