import { registerAs } from '@nestjs/config';
import type { AiModels } from '@erp/shared-types';

/** Providers the API can call. Add a name here and a class in providers/ to support another. */
export const AI_PROVIDER_NAMES = ['openai', 'claude'] as const;
export type AiProviderName = (typeof AI_PROVIDER_NAMES)[number];

export interface AiConfig {
  provider: AiProviderName;
  /** The model for each tier; every agent has a tier. AI_MODEL_SMALL and AI_MODEL_MEDIUM, or AI_MODEL for both. */
  models: AiModels;
  /** Read from OPENAI_API_KEY and ANTHROPIC_API_KEY. Server-side only: never logged or sent to the web app. Empty when not set. */
  openaiApiKey: string;
  anthropicApiKey: string;
  /** Per-request time limit, in milliseconds. */
  timeoutMs: number;
  /** A conversation expires after this long without a message (AI_CONVERSATION_IDLE_MINUTES, 1 to 1440). */
  conversationIdleMs: number;
  /** A conversation ends when it reaches this many messages, questions and answers together (AI_CONVERSATION_MAX_MESSAGES, 2 to 200). */
  conversationMaxMessages: number;
}

const DEFAULT_MODELS: Record<AiProviderName, AiModels> = {
  openai: { small: 'gpt-6-luna', medium: 'gpt-6.1-terra' },
  claude: { small: 'claude-opus-5-5', medium: 'claude-opus-5-5' },
};
const DEFAULT_TIMEOUT_SECONDS = 60;
const DEFAULT_IDLE_MINUTES = 30;
const DEFAULT_MAX_MESSAGES = 40;

function parseProvider(raw: string | undefined): AiProviderName {
  const value = raw?.trim().toLowerCase() || 'openai';
  if (!(AI_PROVIDER_NAMES as readonly string[]).includes(value)) {
    throw new Error(`Invalid AI_PROVIDER "${raw}": expected one of ${AI_PROVIDER_NAMES.join(', ')}`);
  }
  return value as AiProviderName;
}

function parseTimeout(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_TIMEOUT_SECONDS * 1000;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < 5 || seconds > 600) {
    throw new Error(`Invalid AI_TIMEOUT_SECONDS "${raw}": expected a number of seconds between 5 and 600`);
  }
  return Math.round(seconds * 1000);
}

function parseWhole(name: string, raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${name} "${raw}": expected a whole number between ${min} and ${max}`);
  }
  return value;
}

/** Reads the AI settings once at startup. The API starts without a key; AI calls then answer 503. */
export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const provider = parseProvider(env.AI_PROVIDER);
  const both = env.AI_MODEL?.trim();
  return {
    provider,
    models: {
      small: env.AI_MODEL_SMALL?.trim() || both || DEFAULT_MODELS[provider].small,
      medium: env.AI_MODEL_MEDIUM?.trim() || both || DEFAULT_MODELS[provider].medium,
    },
    openaiApiKey: env.OPENAI_API_KEY?.trim() ?? '',
    anthropicApiKey: env.ANTHROPIC_API_KEY?.trim() ?? '',
    timeoutMs: parseTimeout(env.AI_TIMEOUT_SECONDS),
    conversationIdleMs: parseWhole('AI_CONVERSATION_IDLE_MINUTES', env.AI_CONVERSATION_IDLE_MINUTES, DEFAULT_IDLE_MINUTES, 1, 1440) * 60_000,
    conversationMaxMessages: parseWhole('AI_CONVERSATION_MAX_MESSAGES', env.AI_CONVERSATION_MAX_MESSAGES, DEFAULT_MAX_MESSAGES, 2, 200),
  };
}

export const AI_CONFIG = 'ai';

/** Inject with `@Inject(aiConfig.KEY) cfg: ConfigType<typeof aiConfig>`. */
export const aiConfig = registerAs(AI_CONFIG, () => loadAiConfig());
