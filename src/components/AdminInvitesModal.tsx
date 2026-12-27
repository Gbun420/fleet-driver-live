'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  Crown,
  UserPlus,
  Copy,
  Check,
  Trash2,
  Mail,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from 'lucide-react';

export interface InviteRecord {
  id: string;
  email: string;
  code: string;
  role: 'driver';
  status: 'pending' | 'accepted' | 'revoked';
  createdAt: string;
  acceptedAt?: string;
  revokedAt?: string;
  lastUsedAt?: string;
  emailSent?: boolean;
  emailError?: string;
  inviteLink: string;
}

interface AdminInvitesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AdminInvitesModal: React.FC<AdminInvitesModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [invites, setInvites] = useState<InviteRecord[]>([]);
  const [emailInput, setEmailInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createdFeedback, setCreatedFeedback] = useState<{
    email: string;
    inviteCode: string;
    inviteLink: string;
    emailSent?: boolean;
    emailError?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/invites');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Failed to load invites');
        return;
      }
      setInvites(Array.isArray(data.invites) ? data.invites : []);
    } catch {
      setError('Network error loading invites.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadInvites();
      setCreatedFeedback(null);
    }
  }, [isOpen, loadInvites]);

  if (!isOpen) return null;

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim() || isCreating) return;
    setIsCreating(true);
    setError(null);
    setCreatedFeedback(null);

    try {
      const res = await fetch('/api/auth/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Failed to create invite.');
        return;
      }

      setCreatedFeedback({
        email: data.invite?.email || emailInput.trim(),
        inviteCode: data.inviteCode,
        inviteLink: data.inviteLink,
        emailSent: data.emailSent,
        emailError: data.emailError,
      });
      setEmailInput('');
      await loadInvites();
    } catch {
      setError('Network error creating invite.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/auth/invites/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Failed to revoke invite.');
        return;
      }
      await loadInvites();
    } catch {
      setError('Network error revoking invite.');
    } finally {
      setRevokingId(null);
    }
  };

  const getStatusBadge = (status: InviteRecord['status']) => {
    switch (status) {
      case 'accepted':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-950 text-emerald-300 border border-emerald-800 inline-flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Active
          </span>
        );
      case 'pending':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-950 text-amber-300 border border-amber-800 inline-flex items-center gap-1">
            <Clock className="w-3 h-3" /> Pending
          </span>
        );
      case 'revoked':
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-red-950 text-red-300 border border-red-800 inline-flex items-center gap-1">
            <XCircle className="w-3 h-3" /> Revoked
          </span>
        );
    }
  };

  const buildAbsoluteLink = (inviteLink: string) => {
    if (typeof window === 'undefined') return inviteLink;
    if (inviteLink.startsWith('http://') || inviteLink.startsWith('https://')) {
      return inviteLink;
    }
    return `${window.location.origin}${inviteLink.startsWith('/') ? '' : '/'}${inviteLink}`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#111a2e] border border-slate-700 rounded-xl max-w-2xl w-full p-5 shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded transition"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-slate-800">
          <div className="p-2 rounded-lg bg-amber-950/80 border border-amber-700/70 text-amber-300">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white">Driver Access &amp; Invites</h3>
              <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-amber-950 text-amber-300 border border-amber-700/70">
                Admin Master
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Invite drivers by email, copy one-tap access links, or revoke access immediately.
            </p>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="mb-4 p-2.5 rounded-lg bg-red-950/60 border border-red-800 text-red-200 text-xs">
            {error}
          </div>
        )}

        {/* Create Invite Form */}
        <form onSubmit={handleCreateInvite} className="p-3.5 rounded-lg bg-slate-900/50 border border-slate-800 mb-4">
          <label className="block text-xs font-semibold text-slate-300 mb-2">
            Invite New Driver by Email
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                placeholder="driver@example.com"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 focus:border-blue-500 rounded-lg pl-9 pr-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isCreating || !emailInput.trim()}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{isCreating ? 'Creating...' : 'Send / Generate Invite'}</span>
            </button>
          </div>
        </form>

        {/* Newly Created Invite Banner */}
        {createdFeedback && (
          <div className="mb-4 p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-800/80 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-emerald-300">
                Invite ready for {createdFeedback.email}
              </span>
              <span className="text-[11px] text-slate-400">
                {createdFeedback.emailSent
                  ? 'Email sent via Resend'
                  : 'Copy & share link or code manually'}
              </span>
            </div>
            {createdFeedback.emailError && (
              <p className="text-[11px] text-amber-300">
                Email delivery note: {createdFeedback.emailError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  handleCopy(buildAbsoluteLink(createdFeedback.inviteLink), 'new-link')
                }
                className="px-3 py-1.5 rounded bg-emerald-800/60 hover:bg-emerald-700/70 text-emerald-100 text-xs font-semibold flex items-center gap-1.5 border border-emerald-700 transition"
              >
                {copiedKey === 'new-link' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'new-link' ? 'Link Copied' : 'Copy Invite Link'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleCopy(createdFeedback.inviteCode, 'new-code')}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono flex items-center gap-1.5 border border-slate-700 transition"
              >
                {copiedKey === 'new-code' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>Code: {createdFeedback.inviteCode}</span>
              </button>
            </div>
          </div>
        )}

        {/* Invites List */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Driver Invites ({invites.length})
            </h4>
            <button
              type="button"
              onClick={loadInvites}
              disabled={isLoading}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 transition"
            >
              <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {invites.length === 0 ? (
            <div className="p-6 text-center rounded-lg bg-slate-900/40 border border-slate-800 text-xs text-slate-400">
              {isLoading ? 'Loading invites...' : 'No driver invites created yet.'}
            </div>
          ) : (
            <div className="space-y-2">
              {invites.map((inv) => {
                const absLink = buildAbsoluteLink(inv.inviteLink);
                return (
                  <div
                    key={inv.id}
                    className="p-3 rounded-lg bg-slate-900/60 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-white truncate">
                          {inv.email}
                        </span>
                        {getStatusBadge(inv.status)}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <span>Code: {inv.code}</span>
                        <span>
                          Created: {new Date(inv.createdAt).toLocaleDateString('en-GB')}
                        </span>
                        {inv.lastUsedAt && (
                          <span>
                            Last used: {new Date(inv.lastUsedAt).toLocaleDateString('en-GB')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {inv.status !== 'revoked' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCopy(absLink, `link-${inv.id}`)}
                            className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium border border-slate-700 flex items-center gap-1 transition"
                            title="Copy Invite Link"
                          >
                            {copiedKey === `link-${inv.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedKey === `link-${inv.id}` ? 'Copied' : 'Link'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopy(inv.code, `code-${inv.id}`)}
                            className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-mono border border-slate-700 flex items-center gap-1 transition"
                            title="Copy Invite Code"
                          >
                            {copiedKey === `code-${inv.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>Code</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRevoke(inv.id)}
                            disabled={revokingId === inv.id}
                            className="px-2.5 py-1.5 rounded bg-red-950/60 hover:bg-red-900/70 text-red-300 text-[11px] font-semibold border border-red-800/70 flex items-center gap-1 transition disabled:opacity-50"
                            title="Revoke driver access"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{revokingId === inv.id ? '...' : 'Revoke'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-5 pt-3 border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
