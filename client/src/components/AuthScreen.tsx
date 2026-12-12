import React, { useState } from 'react';
import { Landmark, ShieldCheck, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('treasurer@chamavault.local');
  const [password, setPassword] = useState('ChamaPass123!');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({
          full_name: fullName,
          email,
          phone,
          password,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoAccount = (demoEmail: string) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword('ChamaPass123!');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 flex flex-col justify-center py-10 px-4">
      <div className="max-w-md w-full mx-auto bg-white border border-slate-300 rounded-md p-6">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200">
          <div className="w-9 h-9 rounded bg-[#0B6B3A] text-white flex items-center justify-center shrink-0">
            <Landmark className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900">ChamaVault</h1>
            <p className="text-xs text-slate-600">Chama &amp; Sacco Treasury Ledger</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded border border-slate-200 mt-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-1.5 text-xs font-semibold rounded transition-colors ${
              mode === 'login' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-1.5 text-xs font-semibold rounded transition-colors ${
              mode === 'register' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Join Chama
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded border border-red-300 bg-red-50 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Samuel Kariuki"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#0B6B3A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+254712345678"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#0B6B3A]"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#0B6B3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#0B6B3A]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded bg-[#0B6B3A] hover:bg-[#08522c] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <span>{submitting ? 'Processing...' : mode === 'login' ? 'Access Treasury' : 'Create Member Account'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-200">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-2">
            <ShieldCheck className="w-4 h-4 text-[#0B6B3A]" />
            <span>Seeded Demo Accounts (Password: ChamaPass123!)</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <button
              type="button"
              onClick={() => fillDemoAccount('treasurer@chamavault.local')}
              className="p-2 rounded border border-slate-300 hover:bg-slate-50 text-left"
            >
              <div className="font-semibold text-slate-900">Treasurer</div>
              <div className="text-[11px] text-slate-600 truncate">Post entries</div>
            </button>
            <button
              type="button"
              onClick={() => fillDemoAccount('chair@chamavault.local')}
              className="p-2 rounded border border-slate-300 hover:bg-slate-50 text-left"
            >
              <div className="font-semibold text-slate-900">Chair</div>
              <div className="text-[11px] text-slate-600 truncate">Approve loans</div>
            </button>
            <button
              type="button"
              onClick={() => fillDemoAccount('amina@chamavault.local')}
              className="p-2 rounded border border-slate-300 hover:bg-slate-50 text-left"
            >
              <div className="font-semibold text-slate-900">Member</div>
              <div className="text-[11px] text-slate-600 truncate">Request loan</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}