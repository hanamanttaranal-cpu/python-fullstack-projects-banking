import { useState, type FormEvent } from 'react';
import { ArrowRight, Building2, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { apiRequest, setAuthToken } from '../api.ts';
import type { SessionUser, UserRole } from '../types.ts';

interface AuthScreenProps {
  onAuthenticated: (user: SessionUser) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export function AuthScreen({ onAuthenticated, darkMode, onToggleTheme }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, fullName, phone, address }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSandboxLogin(personaRole: UserRole) {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/sandbox-login', {
        method: 'POST',
        body: JSON.stringify({ personaRole }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-5 border-b border-slate-200 dark:border-slate-800">
        <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
          Veridian Bank
        </span>
        <div className="flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
          >
            {darkMode ? 'Light theme' : 'Dark theme'}
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-6 py-12 lg:grid-cols-12 lg:items-start lg:py-16">
        <section className="lg:col-span-6 space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
              Simulated Banking Sandbox · No Real Money
            </p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance]">
              Institutional ledger precision with intelligent financial clarity.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Manage multi-account deposits, transfers, and double-entry statements, monitor compliance alerts, and consult a read-only AI banking assistant grounded exclusively in your own authorized ledger.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-8 sm:grid-cols-2 dark:border-slate-800">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>Double-Entry Bookkeeping</span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Every deposit, withdrawal, and transfer balances debits and credits using decimal-safe integer cents and idempotency keys.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Lock className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>Role-Based Access Control</span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Dedicated portals and server-verified JWT permissions for Customers, Bank Admins, and Support Agents.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Instant Sandbox Role Access
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Launch any pre-seeded role immediately to inspect customer analytics, admin freeze controls, or support alert triage.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleSandboxLogin('CUSTOMER')}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-xs font-medium text-slate-900 transition-colors hover:border-slate-900 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-400"
              >
                <div>
                  <div className="font-semibold">Customer</div>
                  <div className="text-slate-500 dark:text-slate-400">Elena Vance</div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleSandboxLogin('ADMIN')}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-xs font-medium text-slate-900 transition-colors hover:border-slate-900 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-400"
              >
                <div>
                  <div className="font-semibold">Bank Admin</div>
                  <div className="text-slate-500 dark:text-slate-400">Marcus Chen</div>
                </div>
                <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleSandboxLogin('SUPPORT')}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-xs font-medium text-slate-900 transition-colors hover:border-slate-900 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:border-slate-400"
              >
                <div>
                  <div className="font-semibold">Support Agent</div>
                  <div className="text-slate-500 dark:text-slate-400">Priya Nair</div>
                </div>
                <UserCheck className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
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
                className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Register Customer
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jordan Alvarez"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {mode === 'register' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 (415) 555-0123"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      City / Address
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Seattle, WA"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {loading
                  ? 'Authenticating...'
                  : mode === 'login'
                    ? 'Sign In to Veridian Bank'
                    : 'Create Account ($5,000 Sandbox Credit)'}
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
