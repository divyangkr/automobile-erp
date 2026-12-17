import { registerAs } from '@nestjs/config';

/** Twilio's shared WhatsApp sandbox number. */
export const TWILIO_SANDBOX_NUMBER = '+14155238886';

export interface WhatsAppConfig {
  /** TWILIO_ACCOUNT_SID ("AC" and 32 hex characters). */
  accountSid: string;
  /** TWILIO_AUTH_TOKEN. Server-side only: signs webhooks and authorises sending. Never logged or returned. */
  authToken: string;
  /** TWILIO_WHATSAPP_NUMBER as E.164 ("+14155238886" for the sandbox); "whatsapp:" in front is accepted. */
  number: string;
  /** TWILIO_WEBHOOK_URL: the public URL Twilio posts incoming messages to, exactly as set in Twilio. */
  webhookUrl: string;
  /** Twilio's REST API. Fixed; a setting only so tests never reach the real service. */
  apiBaseUrl: string;
}

const E164 = /^\+[1-9]\d{6,14}$/;

function parseSid(raw: string | undefined): string {
  const value = raw?.trim() ?? '';
  if (value && !/^AC[0-9a-fA-F]{32}$/.test(value)) throw new Error('Invalid TWILIO_ACCOUNT_SID: expected "AC" followed by 32 hexadecimal characters');
  return value;
}

function parseNumber(raw: string | undefined): string {
  const value = (raw?.trim() ?? '').replace(/^whatsapp:/i, '').replace(/[\s-]/g, '');
  if (value && !E164.test(value)) throw new Error(`Invalid TWILIO_WHATSAPP_NUMBER "${raw}": expected an international number such as +14155238886`);
  return value;
}

function parseWebhookUrl(raw: string | undefined): string {
  const value = raw?.trim().replace(/\/+$/, '') ?? '';
  if (!value) return '';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid TWILIO_WEBHOOK_URL "${raw}": expected a full URL`);
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('Invalid TWILIO_WEBHOOK_URL: it must use https');
  return value;
}

/** Reads the WhatsApp settings once at startup. The API starts without them; WhatsApp then stays off. */
export function loadWhatsAppConfig(env: NodeJS.ProcessEnv = process.env): WhatsAppConfig {
  return {
    accountSid: parseSid(env.TWILIO_ACCOUNT_SID),
    authToken: env.TWILIO_AUTH_TOKEN?.trim() ?? '',
    number: parseNumber(env.TWILIO_WHATSAPP_NUMBER),
    webhookUrl: parseWebhookUrl(env.TWILIO_WEBHOOK_URL),
    apiBaseUrl: 'https://api.twilio.com',
  };
}

export function isWhatsAppConfigured(config: WhatsAppConfig): boolean {
  return Boolean(config.accountSid && config.authToken && config.number && config.webhookUrl);
}

/** Where Twilio reports delivery status: the webhook URL plus "/status". */
export function statusCallbackUrl(config: WhatsAppConfig): string {
  return config.webhookUrl ? `${config.webhookUrl}/status` : '';
}

export const whatsappConfig = registerAs('whatsapp', () => loadWhatsAppConfig());
