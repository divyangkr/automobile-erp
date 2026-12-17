/**
 * Where the browser keeps the sign-in token. localStorage keeps it across tabs
 * and reloads; acceptable for a demonstration system (see docs/architecture.md).
 */
const TOKEN_KEY = 'erp.authToken';

export function readToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function writeToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
}
