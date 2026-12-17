/** Checks that keep conversations safe to store and to send to the provider. */

/** Conversation IDs are random, so they cannot be guessed: "CNV-" and a version 4 UUID. */
export const CONVERSATION_ID = /^CNV-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const REMOVED = '[removed]';

const SECRETS: [RegExp, string][] = [
  // Anthropic and similar API keys.
  [/\bsk-(?:ant-)?[A-Za-z0-9_-]{16,}/g, REMOVED],
  // Authorisation headers and JSON web tokens (the ERP's sign-in tokens are JWTs).
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi, `Bearer ${REMOVED}`],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, REMOVED],
  // "password: …", "api key = …", "token: …".
  [/\b(password|passcode|api[ _-]?key|secret|token)(\s*[:=]\s*)\S+/gi, `$1$2${REMOVED}`],
];

/**
 * Replaces API keys, tokens and passwords in a message with "[removed]". Applied before a message is stored or sent,
 * so conversation history never holds credentials.
 */
export function redactSecrets(text: string): string {
  return SECRETS.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), text);
}

/** Indian mobile numbers in a text, as 10 digits (the form CRM stores them in), without repeats. */
export function mobileNumbersIn(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/(?<![\d+])(?:\+?91[\s-]?|0)?([6-9]\d{4})[\s-]?(\d{5})(?!\d)/g)) {
    found.add(match[1] + match[2]);
  }
  return [...found];
}
