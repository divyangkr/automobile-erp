import type { WhatsAppConfig } from './whatsapp.config';

/** One WhatsApp message: free text, or an approved template (Content SID and its variables). */
export interface OutgoingWhatsApp {
  /** The customer's number, E.164. */
  to: string;
  body?: string;
  contentSid?: string;
  contentVariables?: Record<string, string>;
  statusCallback?: string;
}

export interface SentWhatsApp {
  sid: string;
  status: string;
}

/** A send that failed. `retryable`: Twilio was unreachable, busy (429) or failing (5xx). */
export class WhatsAppSendError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'WhatsAppSendError';
  }
}

/** Sends WhatsApp messages. The service depends on this, so tests use a fake and another provider could be added. */
export interface WhatsAppSender {
  send(message: OutgoingWhatsApp): Promise<SentWhatsApp>;
}

export const WHATSAPP_SENDER = Symbol('WHATSAPP_SENDER');

const TIMEOUT_MS = 15_000;

/**
 * Twilio's Messages REST API through fetch (no SDK needed): POST /2010-04-01/Accounts/{sid}/Messages.json with Basic
 * authentication. The token is sent only in the Authorization header and never logged.
 */
export class TwilioWhatsAppSender implements WhatsAppSender {
  constructor(
    private readonly config: WhatsAppConfig,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  async send(message: OutgoingWhatsApp): Promise<SentWhatsApp> {
    const { accountSid, authToken, number, apiBaseUrl } = this.config;
    const form = new URLSearchParams({ From: `whatsapp:${number}`, To: `whatsapp:${message.to}` });
    if (message.contentSid) {
      form.set('ContentSid', message.contentSid);
      if (message.contentVariables) form.set('ContentVariables', JSON.stringify(message.contentVariables));
    } else {
      form.set('Body', message.body ?? '');
    }
    if (message.statusCallback) form.set('StatusCallback', message.statusCallback);

    let response: Response;
    try {
      response = await this.fetchFn(`${apiBaseUrl}/2010-04-01/Accounts/${accountSid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new WhatsAppSendError(timedOut ? 'Twilio did not answer in time' : 'Twilio could not be reached', true);
    }

    const payload = (await response.json().catch(() => ({}))) as { sid?: string; status?: string; code?: number; message?: string };
    if (!response.ok) {
      const code = payload.code === undefined ? undefined : String(payload.code);
      throw new WhatsAppSendError(
        `Twilio refused the message (HTTP ${response.status}${code ? `, error ${code}` : ''}): ${payload.message ?? 'no details'}`,
        response.status === 429 || response.status >= 500,
        response.status,
        code,
      );
    }
    if (!payload.sid) throw new WhatsAppSendError('Twilio accepted the message but returned no SID', false, response.status);
    return { sid: payload.sid, status: payload.status ?? 'queued' };
  }
}
