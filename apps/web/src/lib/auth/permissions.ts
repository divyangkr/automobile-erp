import type { AuthUser, Permission } from '@erp/shared-types';

/** Whether the user's role grants the permission. No permission means "any signed-in user". */
export function hasPermission(user: AuthUser | undefined, permission: Permission | undefined): boolean {
  if (!permission) return Boolean(user);
  return Boolean(user?.permissions.includes(permission));
}

/** "Priya Sharma" → "PS" */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters.map((part) => part?.charAt(0).toUpperCase() ?? '').join('') || '?';
}

/** A safe in-app path to return to after sign-in; anything else becomes /dashboard. */
export function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/login')) return '/dashboard';
  return raw;
}
