'use client';

import { queryKeys, type Me, type Permission, type Session } from '@helpdesk/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { api, session } from './api';

type AuthStatus = 'loading' | 'signed-out' | 'signed-in';

interface AuthValue {
  status: AuthStatus;
  token: string | null;
  me: Me | null;
  /** Stores a session returned by a sign-in call */
  startSession: (s: Session) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

// The server render has no session; the client reads localStorage after hydration
const getServerToken = () => undefined;

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const token = useSyncExternalStore<string | null | undefined>(session.subscribe, session.get, getServerToken);

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: api.me.get,
    enabled: Boolean(token),
    staleTime: 60_000,
  });

  const startSession = useCallback(
    (s: Session) => {
      queryClient.clear();
      queryClient.setQueryData(queryKeys.me, s.me);
      session.set(s.token);
    },
    [queryClient],
  );

  const signOut = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Signing out locally is enough if the server is unreachable
    }
    session.clear();
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthValue>(() => {
    const status: AuthStatus = token === undefined ? 'loading' : !token ? 'signed-out' : meQuery.data ? 'signed-in' : 'loading';
    return { status, token: token ?? null, me: token ? (meQuery.data ?? null) : null, startSession, signOut };
  }, [token, meQuery.data, startSession, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** The signed-in agent. Only call below the authenticated shell, where `me` is guaranteed. */
export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error('useMe called before sign-in completed');
  return me;
}

/**
 * Whether the agent holds a privilege (role + individual overrides, computed by the API).
 * Only hides controls: the API enforces every privilege itself.
 */
export function useCan(): (permission: Permission) => boolean {
  const { me } = useAuth();
  return useCallback((permission: Permission) => Boolean(me?.permissions.includes(permission)), [me]);
}
