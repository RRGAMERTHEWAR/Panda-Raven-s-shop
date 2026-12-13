import { useEffect, useState } from 'react';
import { Crown, Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { SHOP_EMBLEM_SRC, SHOP_NAME } from '../types/shop';

export type ShopAccountUsername = 'RavenReap' | 'Panda';

interface AccountStatus {
  username: ShopAccountUsername;
  configured: boolean;
  source: 'env' | 'claimed' | 'unclaimed';
}

interface LoginPageProps {
  onAuthenticated: (session: { username: ShopAccountUsername; token: string }) => void;
}

const ACCOUNTS: Array<{
  username: ShopAccountUsername;
  role: string;
  accent: string;
}> = [
  {
    username: 'RavenReap',
    role: 'Co-Owner · End Sanctum',
    accent: '#A855F7',
  },
  {
    username: 'Panda',
    role: 'Co-Owner · Royal Treasury',
    accent: '#F5B942',
  },
];

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [selectedUser, setSelectedUser] = useState<ShopAccountUsername>('RavenReap');
  const [accountStatuses, setAccountStatuses] = useState<Record<ShopAccountUsername, AccountStatus>>({
    RavenReap: { username: 'RavenReap', configured: false, source: 'unclaimed' },
    Panda: { username: 'Panda', configured: false, source: 'unclaimed' },
  });
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emblemFailed, setEmblemFailed] = useState(false);

  const loadStatuses = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/auth/status');
      const data = await res.json();
      if (res.ok && Array.isArray(data.accounts)) {
        const next: Record<ShopAccountUsername, AccountStatus> = {
          RavenReap: { username: 'RavenReap', configured: false, source: 'unclaimed' },
          Panda: { username: 'Panda', configured: false, source: 'unclaimed' },
        };
        for (const acc of data.accounts as AccountStatus[]) {
          if (acc.username === 'RavenReap' || acc.username === 'Panda') {
            next[acc.username] = acc;
          }
        }
        setAccountStatuses(next);
      }
    } catch {
      setError('Could not connect to the shop server. Please refresh and try again.');
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    loadStatuses();
  }, []);

  const currentStatus = accountStatuses[selectedUser];
  const isClaimMode = !loadingStatus && !currentStatus.configured;

  const handleSelectUser = (username: ShopAccountUsername) => {
    setSelectedUser(username);
    setPassword('');
    setConfirmPassword('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isClaimMode) {
      if (password.length < 6) {
        setError('Please choose a password with at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isClaimMode ? '/api/auth/claim' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: selectedUser, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Sign-in failed.');
      }
      onAuthenticated({ username: data.username, token: data.token });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#09070F] px-4 py-10 text-[#F4F1FA]">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#2B2145] bg-[#120E1E] shadow-2xl">
        {/* Top Enchanting Accent Line */}
        <div className="h-1 w-full bg-gradient-to-r from-[#A855F7] via-[#F5B942] to-[#A855F7]" />

        <div className="p-6 sm:p-8">
          {/* Shop Crest & Header */}
          <div className="flex flex-col items-center text-center">
            {!emblemFailed ? (
              <img
                src={SHOP_EMBLEM_SRC}
                alt="Panda/Raven's Shop crest"
                referrerPolicy="no-referrer"
                onError={() => setEmblemFailed(true)}
                className="h-16 w-16 rounded-xl border border-[#F5B942]/45 object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-[#F5B942]/45 bg-[#1A142B]">
                <Crown className="h-8 w-8 text-[#F5B942]" />
              </div>
            )}

            <div className="mt-4 flex items-center gap-2">
              <Crown className="h-5 w-5 text-[#F5B942]" />
              <h1 className="font-pixel text-lg tracking-wide text-[#F4F1FA]">
                {SHOP_NAME}
              </h1>
            </div>
            <p className="mt-1.5 text-xs text-[#9E94B8]">
              Select your shop owner account to access invoices, catalog &amp; analytics
            </p>
          </div>

          {/* 2-Account Selector: RavenReap & Panda */}
          <div className="mt-6 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Shop owner account">
            {ACCOUNTS.map((acc) => {
              const active = selectedUser === acc.username;
              const status = accountStatuses[acc.username];
              return (
                <button
                  key={acc.username}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectUser(acc.username)}
                  className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-[#A855F7] bg-[#1A142B]'
                      : 'border-[#2B2145] bg-[#09070F] hover:border-[#3F2F66]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-pixel text-xs tracking-wide text-[#F4F1FA]">
                      {acc.username}
                    </span>
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-xs"
                      style={{ backgroundColor: acc.accent }}
                    />
                  </div>
                  <span className="mt-1 text-[11px] text-[#9E94B8]">{acc.role}</span>
                  {!loadingStatus && (
                    <span
                      className={`mt-2 text-[11px] font-medium ${
                        status.configured ? 'text-emerald-400' : 'text-[#F5B942]'
                      }`}
                    >
                      {status.configured ? 'Ready to sign in' : 'First-run setup'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Login / First-Run Claim Form */}
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-xs font-medium text-[#9E94B8]">
                Username
              </label>
              <input
                id="login-username"
                type="text"
                readOnly
                value={selectedUser}
                className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F]/80 px-3.5 py-2.5 font-mono text-sm font-semibold text-[#C084FC] focus:outline-none"
              />
            </div>

            {isClaimMode && (
              <div className="rounded-lg border border-[#F5B942]/35 bg-[#F5B942]/10 p-3 text-xs leading-relaxed text-[#FDE68A]">
                First-time setup for <strong>{selectedUser}</strong>: choose a password below to lock and unlock this account.
              </div>
            )}

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-[#9E94B8]">
                {isClaimMode ? `Create Password for ${selectedUser}` : 'Password'}
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isClaimMode ? 'new-password' : 'current-password'}
                  required
                  minLength={isClaimMode ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isClaimMode ? 'At least 6 characters' : 'Enter your password'}
                  className="w-full rounded-lg border border-[#2B2145] bg-[#09070F] py-2.5 pr-10 pl-3.5 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#9E94B8] hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {isClaimMode && (
              <div>
                <label
                  htmlFor="login-confirm-password"
                  className="block text-xs font-medium text-[#9E94B8]"
                >
                  Confirm Password
                </label>
                <input
                  id="login-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="mt-1.5 w-full rounded-lg border border-[#2B2145] bg-[#09070F] px-3.5 py-2.5 text-sm text-[#F4F1FA] placeholder:text-[#685E82] focus:border-[#A855F7] focus:outline-none"
                />
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || loadingStatus}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#A855F7] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9333EA] disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isClaimMode ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              {submitting
                ? 'Verifying...'
                : isClaimMode
                  ? `Set Password & Sign In as ${selectedUser}`
                  : `Sign In as ${selectedUser}`}
            </button>
          </form>
        </div>
      </div>

      <p className="mt-5 text-center text-xs text-[#685E82]">
        Authorized accounts: RavenReap · Panda
      </p>
    </div>
  );
}
