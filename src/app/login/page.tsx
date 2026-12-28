'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  KeyRound,
  Mail,
  ShieldCheck,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Radio,
} from 'lucide-react';

type LoginMode = 'pin' | 'invite';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [mode, setMode] = useState<LoginMode>('pin');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [email, setEmail] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-fill invite credentials from query params (?invite=...&email=...)
  useEffect(() => {
    const qInvite = searchParams.get('invite') || searchParams.get('code');
    const qEmail = searchParams.get('email');
    if (qInvite || qEmail) {
      setMode('invite');
      if (qInvite) setInviteCode(qInvite.trim());
      if (qEmail) setEmail(qEmail.trim());
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const payload =
        mode === 'pin'
          ? { mode: 'pin', pin: pin.trim() }
          : { mode: 'invite', email: email.trim(), code: inviteCode.trim() };

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data?.error || 'Authentication failed. Check your credentials and try again.');
        return;
      }

      router.push('/');
      router.refresh();
    } catch {
      setError('Network error while signing in. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      {/* Brand Header */}
      <div className="text-center mb-6">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-900 border border-blue-400/30 shadow-lg shadow-blue-950/60 mb-3">
          <span className="font-mono font-extrabold text-white text-lg tracking-wider">FDL</span>
        </div>
        <div className="flex items-center justify-center gap-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Ferrugia Bundy Drivers
          </h1>
          <span className="text-[10px] px-2 py-0.5 rounded font-mono font-semibold bg-slate-800 text-blue-300 border border-slate-700">
            MALTA
          </span>
        </div>
        <p className="text-xs text-slate-400 mt-1.5 flex items-center justify-center gap-1.5">
          <Radio className="w-3.5 h-3.5 text-emerald-400" />
          Y-Plate Cockpit &amp; Operations Access
        </p>
      </div>

      {/* Cockpit Login Card */}
      <div className="dashboard-card p-5 sm:p-6 border-t-2 border-t-blue-500">
        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-slate-800 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('pin');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold transition ${
              mode === 'pin'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Owner PIN</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('invite');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold transition ${
              mode === 'invite'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Invited Driver</span>
          </button>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-950/70 border border-red-800/80 text-red-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'pin' ? (
            <div>
              <label
                htmlFor="owner-pin"
                className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider"
              >
                Master Access PIN
              </label>
              <div className="relative">
                <input
                  id="owner-pin"
                  type={showPin ? 'text' : 'password'}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter access PIN"
                  autoComplete="off"
                  autoCapitalize="characters"
                  required
                  className="w-full bg-slate-950 border border-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl px-4 py-3 pr-11 text-white font-mono text-base tracking-widest placeholder:tracking-normal placeholder:text-slate-600 focus:outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1"
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-2">
                Grants Admin Master access to live dispatch, scoring, and driver invites.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="driver-email"
                  className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider"
                >
                  Driver Email
                </label>
                <input
                  id="driver-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="driver@example.com"
                  autoComplete="email"
                  required
                  className="w-full bg-slate-950 border border-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl px-4 py-3 text-white text-sm placeholder:text-slate-600 focus:outline-none transition"
                />
              </div>

              <div>
                <label
                  htmlFor="invite-code"
                  className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider"
                >
                  Invite Code
                </label>
                <input
                  id="invite-code"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Paste your invite code"
                  autoComplete="off"
                  required
                  className="w-full bg-slate-950 border border-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl px-4 py-3 text-white font-mono text-sm tracking-wider placeholder:tracking-normal placeholder:text-slate-600 focus:outline-none transition"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Use the invite link or code shared by your fleet owner.
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={
              isSubmitting ||
              (mode === 'pin' ? !pin.trim() : !email.trim() || !inviteCode.trim())
            }
            className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm shadow-lg shadow-blue-950/50 transition active:scale-[0.99]"
          >
            {isSubmitting ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                <span>Verifying Access...</span>
              </>
            ) : (
              <>
                <span>Enter Cockpit</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>

      {/* Security Footer */}
      <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500/80" />
        <span>Protected by signed HttpOnly session authentication</span>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-[#0a0f1d] flex flex-col items-center justify-center px-4 py-8 relative overflow-hidden">
      {/* Subtle cockpit radial glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          background:
            'radial-gradient(circle at 50% 20%, rgba(59, 130, 246, 0.22), transparent 60%)',
        }}
      />
      <div className="relative z-10 w-full">
        <Suspense
          fallback={
            <div className="w-full max-w-md mx-auto dashboard-card p-8 text-center text-xs text-slate-400">
              Loading cockpit access...
            </div>
          }
        >
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
