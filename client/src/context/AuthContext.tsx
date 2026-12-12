import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi, getStoredToken, setStoredToken } from '../api/client';
import type { ChamaInfo, UserProfile } from '../types/treasury';

interface AuthContextValue {
  user: UserProfile | null;
  chama: ChamaInfo | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: { full_name: string; email: string; phone: string; password: string }) => Promise<void>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [chama, setChama] = useState<ChamaInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshProfile = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setChama(null);
      setLoading(false);
      return;
    }

    try {
      const data = await authApi.me();
      setUser(data.user);
      setChama(data.chama);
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

  const login = async (email: string, password: string) => {
    const data = await authApi.login(email, password);
    setStoredToken(data.token);
    setUser(data.user);
    setChama(data.chama);
  };

  const register = async (payload: { full_name: string; email: string; phone: string; password: string }) => {
    const data = await authApi.register(payload);
    setStoredToken(data.token);
    setUser(data.user);
    setChama(data.chama);
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
    setChama(null);
  };

  return (
    <AuthContext.Provider value={{ user, chama, loading, login, register, logout, refreshProfile }}>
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