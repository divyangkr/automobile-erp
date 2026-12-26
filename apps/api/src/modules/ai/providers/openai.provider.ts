import type { ConfigType } from '@nestjs/config';
import OpenAI from 'openai';
import type { AiModels, AiStopReason } from '@erp/shared-types';
import { aiConfig } from '../ai.config';
import { AiProviderError, type AiProvider, type AiRequest, type AiResult, type AiToolCall } from './ai-provider';

type CreateParams = OpenAI.Responses.ResponseCreateParamsNonStreaming;

/** The SDK calls the provider makes; tests pass a fake. */
export interface OpenAiResponsesApi {
  create(params: CreateParams, options?: { signal?: AbortSignal }): Promise<OpenAI.Responses.Response>;
  /** The same call, with the reply in pieces. */
  stream?(params: CreateParams, options?: { signal?: AbortSignal }): Promise<AsyncIterable<OpenAI.Responses.ResponseStreamEvent>>;
}

/** Small, cheap and good enough to match a customer's question to the founder's notes. */
const EMBEDDING_MODEL = 'text-embedding-3-small';

/** The SDK retries connection errors, 408, 409, 429 and 5xx itself, with backoff. */
const MAX_RETRIES = 2;

/** OpenAI (the models behind ChatGPT) through the official SDK (Responses API). Built by AiModule's factory. */
export class OpenAiProvider implements AiProvider {
  readonly name = 'openai';
  readonly keyName = 'OPENAI_API_KEY';
  readonly models: AiModels;
  private responses?: OpenAiResponsesApi;
  private sdk?: OpenAI;

  constructor(
    private readonly config: ConfigType<typeof aiConfig>,
    /** For tests: replaces the SDK client. */
    responsesApi?: OpenAiResponsesApi,
  ) {
    this.models = config.models;
    this.responses = responsesApi;
  }

  isConfigured(): boolean {
    return Boolean(this.responses) || this.config.openaiApiKey !== '';
  }

  async generate(request: AiRequest, signal?: AbortSignal, onText?: (text: string) => void): Promise<AiResult> {
    const params: CreateParams = {
      model: this.models[request.tier],
      instructions: request.instructions,
      input: [...request.turns.map((t) => ({ role: t.role, content: t.text })), ...toolItems(request)],
      // Includes the model's reasoning, which is billed as output.
      max_output_tokens: request.maxOutputTokens,
      // The ERP keeps its own history, so OpenAI need not store the reply for later retrieval.
      store: false,
      ...(request.effort ? { reasoning: { effort: request.effort } } : {}),
      ...(request.tools?.length
        ? {
            tools: request.tools.map((t) => ({ type: 'function' as const, name: t.name, description: t.description, parameters: t.parameters, strict: true })),
            tool_choice: request.answerNow ? ('none' as const) : ('auto' as const),
            // Replies are not stored, so the model's reasoning must come back with them to be sent in the next round.
            include: ['reasoning.encrypted_content' as const],
          }
        : {}),
    };

    let response: OpenAI.Responses.Response;
    try {
      const client = this.client();
      response = onText && client.stream ? await this.streamed(client.stream(params, { signal: this.deadline(signal) }), onText) : await client.create(params, { signal });
    } catch (error) {
      throw toOpenAiProviderError(error);
    }
    if (response.status === 'failed') {
      const code = response.error?.code;
      throw new AiProviderError(code === 'rate_limit_exceeded' ? 'rate_limited' : 'unavailable', `OpenAI could not finish the reply (${code ?? 'no reason given'})`);
    }

    const parts = response.output.flatMap((item) => (item.type === 'message' ? item.content : []));
    const toolCalls = response.status === 'completed' ? toolCallsOf(response) : [];
    return {
      text: parts
        .flatMap((part) => (part.type === 'output_text' ? [part.text] : []))
        .join('')
        .trim(),
      model: response.model,
      stopReason: parts.some((part) => part.type === 'refusal') ? 'refused' : stopReasonOf(response),
      usage: { inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 },
      ...(toolCalls.length > 0 ? { toolCalls, continuation: response.output } : {}),
    };
  }

  /** The SDK's own timeout only covers the wait for a stream to start. */
  private deadline(signal?: AbortSignal): AbortSignal {
    const timeout = AbortSignal.timeout(this.config.timeoutMs);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
  }

  /** Passes the text on as it arrives, then returns the whole response. */
  private async streamed(events: Promise<AsyncIterable<OpenAI.Responses.ResponseStreamEvent>>, onText: (text: string) => void): Promise<OpenAI.Responses.Response> {
    for await (const event of await events) {
      if (event.type === 'response.output_text.delta') onText(event.delta);
      else if (event.type === 'response.completed' || event.type === 'response.incomplete' || event.type === 'response.failed') return event.response;
      else if (event.type === 'error') throw new AiProviderError(event.code === 'rate_limit_exceeded' ? 'rate_limited' : 'unavailable', `OpenAI stopped the reply (${event.code ?? 'no reason given'})`);
    }
    throw new AiProviderError('timeout', 'The reply from OpenAI stopped before its end');
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    if (!this.config.openaiApiKey) throw new AiProviderError('not_configured', 'OPENAI_API_KEY is not set');
    this.sdk ??= new OpenAI({ apiKey: this.config.openaiApiKey, timeout: this.config.timeoutMs, maxRetries: MAX_RETRIES });
    const response = await this.sdk.embeddings.create({ model: EMBEDDING_MODEL, input: texts });
    return [...response.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
  }

  /** Created on first use, so the API starts (and the rest of the ERP works) without a key. */
  private client(): OpenAiResponsesApi {
    if (this.responses) return this.responses;
    if (!this.config.openaiApiKey) throw new AiProviderError('not_configured', 'OPENAI_API_KEY is not set');
    const sdk = new OpenAI({ apiKey: this.config.openaiApiKey, timeout: this.config.timeoutMs, maxRetries: MAX_RETRIES });
    this.responses = {
      create: (params, options) => sdk.responses.create(params, options),
      stream: (params, options) => sdk.responses.create({ ...params, stream: true }, options),
    };
    return this.responses;
  }
}

/** Earlier rounds: what the model returned, unchanged, then the result of each call. */
function toolItems(request: AiRequest): OpenAI.Responses.ResponseInputItem[] {
  return (request.steps ?? []).flatMap((step) => [
    ...(step.continuation as OpenAI.Responses.ResponseInputItem[]),
    ...step.results.map((r) => ({ type: 'function_call_output' as const, call_id: r.id, output: r.output })),
  ]);
}

function toolCallsOf(response: OpenAI.Responses.Response): AiToolCall[] {
  return response.output.flatMap((item) => (item.type === 'function_call' ? [{ id: item.call_id, name: item.name, input: parseJson(item.arguments) }] : []));
}

/** Undefined when the model sent broken JSON; the input check then refuses it. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function stopReasonOf(response: OpenAI.Responses.Response): AiStopReason {
  if (response.status === 'completed') return 'complete';
  if (response.incomplete_details?.reason === 'max_output_tokens') return 'max_tokens';
  if (response.incomplete_details?.reason === 'content_filter') return 'refused';
  return 'other';
}

/** SDK errors in provider-neutral terms. A rejected key's message is not passed on: OpenAI echoes part of the key in it. */
export function toOpenAiProviderError(error: unknown): AiProviderError {
  if (error instanceof AiProviderError) return error;
  if (error instanceof OpenAI.APIConnectionTimeoutError) return new AiProviderError('timeout', 'OpenAI did not answer in time');
  if (error instanceof OpenAI.APIUserAbortError) return new AiProviderError('timeout', 'The request was cancelled');
  if (error instanceof OpenAI.APIConnectionError) return new AiProviderError('unavailable', 'Could not reach OpenAI');
  if (error instanceof OpenAI.AuthenticationError || error instanceof OpenAI.PermissionDeniedError) {
    return new AiProviderError('auth', 'OpenAI rejected the API key', error.status);
  }
  if (error instanceof OpenAI.RateLimitError) {
    // The same status covers "too fast" and "no credit left"; waiting only helps with the first.
    return error.code === 'insufficient_quota'
      ? new AiProviderError('out_of_credit', 'The OpenAI account has no credit left', 429)
      : new AiProviderError('rate_limited', 'OpenAI is rate-limiting requests', 429);
  }
  if (error instanceof OpenAI.BadRequestError || error instanceof OpenAI.NotFoundError || error instanceof OpenAI.UnprocessableEntityError) {
    return new AiProviderError('invalid_request', `OpenAI rejected the request: ${error.message}`, error.status);
  }
  if (error instanceof OpenAI.APIError) {
    return new AiProviderError('unavailable', `OpenAI returned an error (${error.status ?? 'no status'})`, error.status ?? undefined);
  }
  return new AiProviderError('unavailable', error instanceof Error ? error.message : 'Unknown error calling OpenAI');
}
