import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi, getStoredToken, setStoredToken } from '../api/client';
import type { ChamaInfo, UserProfile } from '../types/treasury';

interface AuthContextValue {
  user: UserProfile | null;
  chama: ChamaInfo | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    full_name: string;
    email: string;
    phone: string;
    password: string;
    chama_code?: string;
  }) => Promise<void>;
  applySession: (token: string, user: UserProfile, chama: ChamaInfo) => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [chama, setChama] = useState<ChamaInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const applySession = useCallback((token: string, nextUser: UserProfile, nextChama: ChamaInfo) => {
    setStoredToken(token);
    setUser(nextUser);
    setChama(nextChama);
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setChama(null);
      setLoading(false);
      return;
    }

    try {
      const me = await authApi.me();
      setUser(me.user);
      setChama(me.chama);
    } catch {
      setStoredToken(null);
      setUser(null);
      setChama(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await authApi.login(email, password);
      applySession(res.token, res.user, res.chama);
    },
    [applySession]
  );

  const register = useCallback(
    async (payload: {
      full_name: string;
      email: string;
      phone: string;
      password: string;
      chama_code?: string;
    }) => {
      const res = await authApi.register(payload);
      applySession(res.token, res.user, res.chama);
    },
    [applySession]
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setChama(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, chama, loading, login, register, applySession, logout, refreshProfile }}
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