import React from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthScreen } from './components/AuthScreen';
import { TreasuryDashboard } from './components/TreasuryDashboard';

function RootView() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center text-sm font-semibold text-slate-700">
        Loading ChamaVault Treasury...
      </div>
    );
  }

  return user ? <TreasuryDashboard /> : <AuthScreen />;
}

export default function App() {
  return (
    <AuthProvider>
      <RootView />
    </AuthProvider>
  );
}