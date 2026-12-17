'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthUser, LoginResponse, Permission } from '@erp/shared-types';
import * as authApi from '@/lib/api/auth';
import { ApiError, errorMessage, setUnauthorizedHandler } from '@/lib/api/client';
import { hasPermission } from './permissions';
import { clearToken, readToken, writeToken } from './token-storage';

export type AuthState =
  | { status: 'loading' }
  /** `reason: 'expired'` when a session ended on its own (expiry, deactivation). */
  | { status: 'anonymous'; reason?: 'expired' }
  | { status: 'authenticated'; user: AuthUser }
  /** The saved session could not be checked because the API is unreachable. */
  | { status: 'unavailable'; message: string };

interface AuthContextValue {
  state: AuthState;
  /** The signed-in user, if any. */
  user: AuthUser | undefined;
  login: (email: string, password: string) => Promise<void>;
  /** Sign in as a sample user (also used to switch users). */
  loginAsDemoUser: (userId: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Whether the signed-in user's role grants the permission. */
  can: (permission: Permission | undefined) => boolean;
  /** Re-check the saved session, e.g. after the API comes back. */
  retry: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** Holds who is signed in. Wrap the whole app; read it with useAuth(). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // Restore the session saved in this browser, if any.
  useEffect(() => {
    const token = readToken();
    if (!token) {
      setState({ status: 'anonymous' });
      return;
    }
    const controller = new AbortController();
    setState({ status: 'loading' });
    authApi
      .getCurrentUser(controller.signal)
      .then((user) => setState({ status: 'authenticated', user }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          clearToken();
          setState({ status: 'anonymous', reason: 'expired' });
        } else {
          setState({ status: 'unavailable', message: errorMessage(error) });
        }
      });
    return () => controller.abort();
  }, [attempt]);

  // Any API call that comes back 401 ends the session.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearToken();
      setState({ status: 'anonymous', reason: 'expired' });
    });
    return () => setUnauthorizedHandler(undefined);
  }, []);

  const startSession = useCallback((session: LoginResponse) => {
    writeToken(session.token);
    setState({ status: 'authenticated', user: session.user });
  }, []);

  const login = useCallback(
    async (email: string, password: string) => startSession(await authApi.login(email, password)),
    [startSession],
  );

  const loginAsDemoUser = useCallback(
    async (userId: string) => {
      // End the current session first so its token is revoked.
      if (readToken()) await authApi.logout().catch(() => undefined);
      startSession(await authApi.demoLogin(userId));
    },
    [startSession],
  );

  const logout = useCallback(async () => {
    await authApi.logout().catch(() => undefined); // sign out locally even if the API is unreachable
    clearToken();
    setState({ status: 'anonymous' });
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const value = useMemo<AuthContextValue>(() => {
    const user = state.status === 'authenticated' ? state.user : undefined;
    return {
      state,
      user,
      login,
      loginAsDemoUser,
      logout,
      can: (permission) => hasPermission(user, permission),
      retry,
    };
  }, [state, login, loginAsDemoUser, logout, retry]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
