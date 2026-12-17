import 'reflect-metadata';
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import { HttpException, Logger } from '@nestjs/common';
import OpenAI from 'openai';
import { validate } from '../src/common/validation/schema';
import { ValidationException } from '../src/common/validation/validation.exception';
import { TEST_AGENT } from '../src/modules/ai/agents/test.agent';
import { loadAiConfig, type AiConfig } from '../src/modules/ai/ai.config';
import { AgentRegistry } from '../src/modules/ai/agent.registry';
import { AiOrchestrator } from '../src/modules/ai/ai.orchestrator';
import { aiTestSchema } from '../src/modules/ai/ai.schema';
import { AiProviderError, type AiProvider, type AiRequest, type AiResult } from '../src/modules/ai/providers/ai-provider';
import { ClaudeProvider, toProviderError, type ClaudeMessagesApi } from '../src/modules/ai/providers/claude.provider';
import { OpenAiProvider, toOpenAiProviderError, type OpenAiResponsesApi } from '../src/modules/ai/providers/openai.provider';

/** AI-1: config, the provider interface, the OpenAI and Claude providers (with fake SDKs) and the orchestrator. No network. */

const config = (over: Partial<AiConfig> = {}): AiConfig => ({ provider: 'claude', models: { small: 'claude-haiku-5-5', medium: 'claude-opus-5-5' }, openaiApiKey: '', anthropicApiKey: '', timeoutMs: 60_000, conversationIdleMs: 1_800_000, conversationMaxMessages: 40, ...over });

class FakeProvider implements AiProvider {
  readonly name = 'fake';
  readonly keyName = 'FAKE_API_KEY';
  readonly models = { small: 'fake-1', medium: 'fake-2' };
  requests: AiRequest[] = [];
  constructor(
    private readonly answer: () => Promise<AiResult>,
    private readonly configured = true,
  ) {}
  isConfigured() {
    return this.configured;
  }
  generate(request: AiRequest) {
    this.requests.push(request);
    return this.answer();
  }
}

const result = (over: Partial<AiResult> = {}): AiResult => ({ text: 'Hello from the test agent.', model: 'fake-1', stopReason: 'complete', usage: { inputTokens: 40, outputTokens: 9 }, ...over });

/** A fake BetaMessage with only the fields the provider reads. */
function message(content: unknown[], stop: Anthropic.Beta.BetaStopReason = 'end_turn', model = 'claude-opus-5-5') {
  return { model, content, stop_reason: stop, usage: { input_tokens: 30, cache_creation_input_tokens: 0, cache_read_input_tokens: 5, output_tokens: 12 } } as unknown as Anthropic.Beta.BetaMessage;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof HttpException, `expected an HttpException, got ${String(error)}`);
    return error.getStatus();
  }
  assert.fail('expected the call to fail');
}

describe('AI-1 foundation', () => {
  before(() => Logger.overrideLogger(false));

  describe('config', () => {
    it('defaults to OpenAI (Luna and Terra) with no key; the API still starts', () => {
      const c = loadAiConfig({});
      assert.equal(c.provider, 'openai');
      assert.deepEqual(c.models, { small: 'gpt-6-luna', medium: 'gpt-6.1-terra' });
      assert.equal(c.openaiApiKey, '');
      assert.equal(c.anthropicApiKey, '');
      assert.equal(c.timeoutMs, 60_000);
    });

    it('reads the key, model and timeout from the environment', () => {
      const c = loadAiConfig({ ANTHROPIC_API_KEY: '  sk-test  ', AI_MODEL: 'claude-sonnet-5-5', AI_TIMEOUT_SECONDS: '30', AI_PROVIDER: 'Claude' });
      assert.deepEqual(c, { provider: 'claude', models: { small: 'claude-sonnet-5-5', medium: 'claude-sonnet-5-5' }, openaiApiKey: '', anthropicApiKey: 'sk-test', timeoutMs: 30_000, conversationIdleMs: 1_800_000, conversationMaxMessages: 40 });
    });

    it('takes a model for each tier, ahead of AI_MODEL', () => {
      const c = loadAiConfig({ OPENAI_API_KEY: ' sk-test ', AI_MODEL: 'one-model', AI_MODEL_MEDIUM: 'better-model' });
      assert.equal(c.openaiApiKey, 'sk-test');
      assert.deepEqual(c.models, { small: 'one-model', medium: 'better-model' });
    });

    it('rejects an unknown provider or a bad timeout at startup', () => {
      assert.throws(() => loadAiConfig({ AI_PROVIDER: 'other' }), /AI_PROVIDER/);
      assert.throws(() => loadAiConfig({ AI_TIMEOUT_SECONDS: '1' }), /AI_TIMEOUT_SECONDS/);
      assert.throws(() => loadAiConfig({ AI_CONVERSATION_IDLE_MINUTES: '0' }), /AI_CONVERSATION_IDLE_MINUTES/);
      assert.throws(() => loadAiConfig({ AI_CONVERSATION_MAX_MESSAGES: '3.5' }), /AI_CONVERSATION_MAX_MESSAGES/);
      assert.equal(loadAiConfig({ AI_CONVERSATION_IDLE_MINUTES: '5' }).conversationIdleMs, 300_000);
    });
  });

  describe('request validation', () => {
    it('needs a message of 1 to 4,000 characters and nothing else', () => {
      assert.deepEqual(validate(aiTestSchema, { message: '  Hi  ' }, 'create'), { message: 'Hi' });
      assert.throws(() => validate(aiTestSchema, { message: '   ' }, 'create'), ValidationException);
      assert.throws(() => validate(aiTestSchema, { message: 'x'.repeat(4001) }, 'create'), ValidationException);
      assert.throws(() => validate(aiTestSchema, { message: 'Hi', model: 'other' }, 'create'), ValidationException);
      assert.throws(() => validate(aiTestSchema, 'Hi', 'create'), ValidationException);
    });
  });

  describe('orchestrator', () => {
    it("sends the agent's fixed instructions and the message, and returns the reply", async () => {
      const provider = new FakeProvider(async () => result());
      const reply = await new AiOrchestrator(provider, new AgentRegistry()).run(TEST_AGENT, 'Are you there?', { userId: 'USR-0001' });
      assert.equal(reply.reply, 'Hello from the test agent.');
      assert.equal(reply.agent, 'test');
      assert.equal(reply.provider, 'fake');
      assert.equal(reply.stopReason, 'complete');
      assert.ok(reply.durationMs >= 0);
      assert.deepEqual(provider.requests, [
        { tier: 'small', instructions: TEST_AGENT.instructions, turns: [{ role: 'user', text: 'Are you there?' }], maxOutputTokens: TEST_AGENT.maxOutputTokens, effort: 'low' },
      ]);
    });

    it('answers 503 without calling the provider when it is not configured', async () => {
      const provider = new FakeProvider(async () => result(), false);
      assert.equal(await statusOf(new AiOrchestrator(provider, new AgentRegistry()).run(TEST_AGENT, 'Hi', { userId: 'u' })), 503);
      assert.equal(provider.requests.length, 0);
    });

    it('maps each provider failure to an HTTP status', async () => {
      const cases: [AiProviderError['kind'], number][] = [
        ['not_configured', 503],
        ['auth', 503],
        ['rate_limited', 429],
        ['out_of_credit', 503],
        ['timeout', 504],
        ['unavailable', 502],
        ['invalid_request', 502],
      ];
      for (const [kind, status] of cases) {
        const provider = new FakeProvider(async () => {
          throw new AiProviderError(kind, 'boom');
        });
        assert.equal(await statusOf(new AiOrchestrator(provider, new AgentRegistry()).run(TEST_AGENT, 'Hi', { userId: 'u' })), status, kind);
      }
    });

    it('replaces a refusal or an empty answer with a short apology', async () => {
      const refused = await new AiOrchestrator(new FakeProvider(async () => result({ text: '', stopReason: 'refused' })), new AgentRegistry()).run(TEST_AGENT, 'Hi', { userId: 'u' });
      assert.equal(refused.stopReason, 'refused');
      assert.match(refused.reply, /cannot help/);
    });

    it('reports status without the key', () => {
      const status = new AiOrchestrator(new ClaudeProvider(config({ anthropicApiKey: 'sk-secret' })), new AgentRegistry()).status();
      assert.deepEqual(status, { provider: 'claude', models: { small: 'claude-haiku-5-5', medium: 'claude-opus-5-5' }, configured: true });
      assert.ok(!JSON.stringify(status).includes('sk-secret'));
      assert.equal(new ClaudeProvider(config()).isConfigured(), false);
    });
  });

  describe('OpenAI provider', () => {
    const openai = (over: Partial<AiConfig> = {}) => config({ provider: 'openai', models: { small: 'gpt-6-luna', medium: 'gpt-6.1-terra' }, ...over });
    const ask = (tier: AiRequest['tier']): AiRequest => ({ tier, instructions: 'Be brief.', turns: [{ role: 'user', text: 'Hi' }], maxOutputTokens: 4000, effort: 'low' });
    /** A fake Response with only the fields the provider reads. */
    const response = (content: unknown[], over: object = {}) =>
      ({
        model: 'gpt-6-luna',
        status: 'completed',
        incomplete_details: null,
        error: null,
        output: [{ type: 'reasoning', summary: [] }, { type: 'message', content }],
        usage: { input_tokens: 35, output_tokens: 12 },
        ...over,
      }) as unknown as OpenAI.Responses.Response;
    const answering = (reply: OpenAI.Responses.Response, sent: OpenAI.Responses.ResponseCreateParamsNonStreaming[] = []): OpenAiResponsesApi => ({
      create: async (params) => {
        sent.push(params);
        return reply;
      },
    });

    it("builds the Responses request with the tier's model and reads the text and usage", async () => {
      const sent: OpenAI.Responses.ResponseCreateParamsNonStreaming[] = [];
      const provider = new OpenAiProvider(openai(), answering(response([{ type: 'output_text', text: 'Hello ' }, { type: 'output_text', text: 'there.' }]), sent));
      assert.deepEqual(await provider.generate(ask('small')), { text: 'Hello there.', model: 'gpt-6-luna', stopReason: 'complete', usage: { inputTokens: 35, outputTokens: 12 } });
      await provider.generate(ask('medium'));
      assert.deepEqual(sent.map((p) => p.model), ['gpt-6-luna', 'gpt-6.1-terra']);
      assert.deepEqual(sent[0], {
        model: 'gpt-6-luna',
        instructions: 'Be brief.',
        input: [{ role: 'user', content: 'Hi' }],
        max_output_tokens: 4000,
        store: false,
        reasoning: { effort: 'low' },
      });
    });

    it('streams the text as it is written and returns the same result; a reply that stops early is a timeout', async () => {
      const events = (...list: object[]): OpenAiResponsesApi => ({
        ...answering(response([])),
        stream: async () =>
          (async function* () {
            yield* list as OpenAI.Responses.ResponseStreamEvent[];
          })(),
      });
      const parts = ['Hello ', 'there.'];
      const deltas = parts.map((delta) => ({ type: 'response.output_text.delta', delta }));
      const heard: string[] = [];
      const whole = response([{ type: 'output_text', text: 'Hello there.' }]);
      const out = await new OpenAiProvider(openai(), events(...deltas, { type: 'response.completed', response: whole })).generate(ask('small'), undefined, (t) => heard.push(t));
      assert.deepEqual(heard, parts);
      assert.equal(out.text, 'Hello there.');
      await assert.rejects(new OpenAiProvider(openai(), events(...deltas)).generate(ask('small'), undefined, () => undefined), (e: unknown) => e instanceof AiProviderError && e.kind === 'timeout');
    });

    it('recognises refusals, cut-off replies and failed ones', async () => {
      const stop = async (reply: OpenAI.Responses.Response) => (await new OpenAiProvider(openai(), answering(reply)).generate(ask('small'))).stopReason;
      assert.equal(await stop(response([{ type: 'refusal', refusal: 'No.' }])), 'refused');
      assert.equal(await stop(response([], { status: 'incomplete', incomplete_details: { reason: 'content_filter' } })), 'refused');
      assert.equal(await stop(response([], { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })), 'max_tokens');
      await assert.rejects(stop(response([], { status: 'failed', error: { code: 'server_error', message: 'x' } })), (e: unknown) => e instanceof AiProviderError && e.kind === 'unavailable');
    });

    it('fails as not configured without a key, before any network call', async () => {
      assert.equal(new OpenAiProvider(openai()).isConfigured(), false);
      assert.equal(new OpenAiProvider(openai({ openaiApiKey: 'sk-test' })).isConfigured(), true);
      await assert.rejects(new OpenAiProvider(openai()).generate(ask('small')), (e: unknown) => e instanceof AiProviderError && e.kind === 'not_configured');
    });

    it('turns SDK errors into provider-neutral kinds, keeping the key out', () => {
      const headers = new Headers();
      const kinds = [
        [new OpenAI.AuthenticationError(401, {}, 'Incorrect API key provided: sk-abc', headers), 'auth'],
        [new OpenAI.RateLimitError(429, { code: 'rate_limit_exceeded' }, 'slow down', headers), 'rate_limited'],
        [new OpenAI.RateLimitError(429, { code: 'insufficient_quota' }, 'no credit', headers), 'out_of_credit'],
        [new OpenAI.BadRequestError(400, {}, 'bad', headers), 'invalid_request'],
        [new OpenAI.NotFoundError(404, {}, 'no model', headers), 'invalid_request'],
        [new OpenAI.InternalServerError(500, {}, 'down', headers), 'unavailable'],
        [new OpenAI.APIConnectionTimeoutError(), 'timeout'],
        [new OpenAI.APIConnectionError({ message: 'offline' }), 'unavailable'],
        [new Error('odd'), 'unavailable'],
      ] as const;
      for (const [error, kind] of kinds) assert.equal(toOpenAiProviderError(error).kind, kind, error.constructor.name);
      assert.ok(!toOpenAiProviderError(kinds[0][0]).message.includes('sk-abc'));
    });
  });

  describe('Claude provider', () => {
    it('builds the Messages request and reads the text, stop reason and usage', async () => {
      const sent: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming[] = [];
      const api: ClaudeMessagesApi = {
        create: async (params) => {
          sent.push(params);
          return message([{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: 'Hello ' }, { type: 'text', text: 'there.' }]);
        },
      };
      const out = await new ClaudeProvider(config(), api).generate({ tier: 'medium', instructions: 'Be brief.', turns: [{ role: 'user', text: 'Hi' }], maxOutputTokens: 4000, effort: 'low' });
      assert.deepEqual(out, { text: 'Hello there.', model: 'claude-opus-5-5', stopReason: 'complete', usage: { inputTokens: 35, outputTokens: 12 } });
      assert.equal(sent.length, 1);
      const p = sent[0];
      assert.equal(p.model, 'claude-opus-5-5');
      assert.equal(p.max_tokens, 4000);
      assert.equal(p.system, 'Be brief.');
      assert.deepEqual(p.messages, [{ role: 'user', content: 'Hi' }]);
      assert.deepEqual(p.output_config, { effort: 'low' });
      assert.equal(p.fallbacks, 'default');
      assert.deepEqual(p.betas, ['server-side-fallback-2026-07-01']);
      assert.equal('thinking' in p, false); // adaptive thinking is the default on current models
    });

    it('sends no fallback to models that do not take one', async () => {
      let sent: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming | undefined;
      const api: ClaudeMessagesApi = {
        create: async (params) => {
          sent = params;
          return message([{ type: 'text', text: 'ok' }], 'max_tokens', 'claude-haiku-5-5');
        },
      };
      const out = await new ClaudeProvider(config(), api).generate({ tier: 'small', instructions: 'x', turns: [{ role: 'user', text: 'Hi' }], maxOutputTokens: 100 });
      assert.equal(sent?.fallbacks, undefined);
      assert.equal(sent?.betas, undefined);
      assert.equal(sent?.output_config, undefined);
      assert.equal(out.stopReason, 'max_tokens');
    });

    it('fails as not configured without a key, before any network call', async () => {
      await assert.rejects(
        new ClaudeProvider(config()).generate({ tier: 'small', instructions: 'x', turns: [{ role: 'user', text: 'Hi' }], maxOutputTokens: 100 }),
        (e: unknown) => e instanceof AiProviderError && e.kind === 'not_configured',
      );
    });

    it('turns SDK errors into provider-neutral kinds', () => {
      const headers = new Headers();
      const kinds = [
        [new Anthropic.AuthenticationError(401, {}, 'invalid x-api-key', headers), 'auth'],
        [new Anthropic.PermissionDeniedError(403, {}, 'denied', headers), 'auth'],
        [new Anthropic.RateLimitError(429, {}, 'rate limited', headers), 'rate_limited'],
        [new Anthropic.BadRequestError(400, {}, 'bad', headers), 'invalid_request'],
        [new Anthropic.NotFoundError(404, {}, 'no model', headers), 'invalid_request'],
        [new Anthropic.InternalServerError(529, {}, 'overloaded', headers), 'unavailable'],
        [new Anthropic.APIConnectionTimeoutError(), 'timeout'],
        [new Anthropic.APIConnectionError({ message: 'offline' }), 'unavailable'],
        [new Error('odd'), 'unavailable'],
      ] as const;
      for (const [error, kind] of kinds) assert.equal(toProviderError(error).kind, kind, error.constructor.name);
    });
  });
});
