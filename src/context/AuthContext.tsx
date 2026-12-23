import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../services/api';
import type { Business, User } from '../types';

interface AuthContextValue {
  user: User | null;
  business: Business | null;
  loading: boolean;
  setSession: (payload: { token?: string; user: User | null; business?: Business | null }) => void;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  updateBusinessState: (biz: Business | null) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: User; business: Business | null }>('/api/auth/me');
      setUser(data.user);
      setBusiness(data.business || null);
    } catch {
      setUser(null);
      setBusiness(null);
      setAuthToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const setSession = useCallback(
    (payload: { token?: string; user: User | null; business?: Business | null }) => {
      if (payload.token) {
        setAuthToken(payload.token);
      }
      setUser(payload.user);
      setBusiness(payload.business ?? null);
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed to clear local session state
    }
    setAuthToken(null);
    setUser(null);
    setBusiness(null);
  }, []);

  const updateBusinessState = useCallback((biz: Business | null) => {
    setBusiness(biz);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        business,
        loading,
        setSession,
        refreshSession,
        logout,
        updateBusinessState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
