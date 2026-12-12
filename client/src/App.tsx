import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthScreen } from './components/AuthScreen';
import { TreasuryDashboard } from './components/TreasuryDashboard';

function ChamaVaultShell() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex items-center justify-center text-sm font-semibold text-slate-600">
        Loading ChamaVault Treasury...
      </div>
    );
  }

  return user ? <TreasuryDashboard /> : <AuthScreen />;
}

export function App() {
  return (
    <AuthProvider>
      <ChamaVaultShell />
    </AuthProvider>
  );
}

export default App;