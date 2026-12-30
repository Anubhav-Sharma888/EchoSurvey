import React, { useState } from 'react';
import {
  FileUp,
  Share2,
  Link2,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  LogOut,
  Users,
  Play,
  Loader2,
  AlertCircle,
  AudioLines,
} from 'lucide-react';
import { signInWithGoogle, signOut } from '../services/supabaseClient.js';

export default function HomeWorkspace({
  user,
  onOpenImportModal,
  onOpenCreatorStudio,
  onStartSampleTemplate,
  onOpenSlugLink,
}) {
  const [inviteInput, setInviteInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signInWithGoogle('/');
    } catch (err) {
      setAuthError(err?.message || 'Unable to start Google Sign-In.');
      setAuthBusy(false);
    }
  };

  const handleOpenInvite = (e) => {
    e.preventDefault();
    const raw = inviteInput.trim();
    if (!raw) return;
    const match = raw.match(/\/s\/([a-zA-Z0-9_-]+)/);
    const slug = match ? match[1] : raw.replace(/[^a-zA-Z0-9_-]/g, '');
    if (slug) {
      onOpenSlugLink(slug);
    }
  };

  return (
    <div className="space-y-4">
      {/* Dark Forest Acoustic Hero Card (Matches Figma Screen 01) */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B1F1B] via-[#0F2C26] to-[#081714] p-6 text-white shadow-[0_12px_32px_rgba(11,31,27,0.18)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-emerald-400/15 blur-3xl"
        />

        <div className="relative space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-emerald-300 ring-1 ring-emerald-400/25">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            GEMINI AUDIO · VOICE-VERIFIED
          </div>

          <h1 className="text-[24px] font-extrabold leading-[1.2] tracking-tight text-white sm:text-[26px]">
            Turn any PDF or Word survey into a hands-free voice interview.
          </h1>
          <p className="text-[13px] leading-relaxed text-emerald-100/75">
            Upload a questionnaire, share one verified link via WhatsApp or email, and collect
            checked PDFs + audio proof privately in your workspace.
          </p>

          {authError && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-500/15 p-3 text-xs text-rose-200 ring-1 ring-rose-400/30">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <span>{authError}</span>
            </div>
          )}

          {!user ? (
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={authBusy}
                onClick={handleGoogleSignIn}
                className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-400 px-5 text-sm font-bold text-[#0B1215] shadow-sm transition hover:bg-emerald-300 active:scale-[0.99] disabled:opacity-50"
              >
                {authBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-5 w-5" />
                )}
                Sign in with Google to Create a Survey
              </button>

              <button
                type="button"
                onClick={onOpenCreatorStudio}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-white/10 px-4 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/15"
              >
                Sign in with Email Instead
              </button>
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs text-emerald-50 ring-1 ring-white/10">
                <span className="truncate">
                  Signed in as <strong className="text-white">{user.email}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-200 hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={onOpenImportModal}
                  className="flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-emerald-400 px-4 text-sm font-bold text-[#0B1215] transition hover:bg-emerald-300 active:scale-[0.99]"
                >
                  <FileUp className="h-4 w-4" />
                  Upload PDF / Word
                </button>

                <button
                  type="button"
                  onClick={onOpenCreatorStudio}
                  className="flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/15"
                >
                  <Users className="h-4 w-4" />
                  My Surveys
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Have a Survey Invite Link Card */}
      <form
        onSubmit={handleOpenInvite}
        className="rounded-3xl bg-white p-5 shadow-[0_2px_12px_rgba(11,18,21,0.04)] ring-1 ring-[#E6E9E4]"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-[#0B1215]">
          <Link2 className="h-4 w-4 text-emerald-600" />
          Have a Survey Invite Link?
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#526067]">
          Paste a link or code shared via WhatsApp or email to verify your Gmail and begin.
        </p>
        <div className="mt-3.5 flex items-center gap-2">
          <input
            type="text"
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            placeholder="Paste survey link (e.g. .../s/ev-survey-abc)"
            className="min-h-[46px] flex-1 rounded-xl bg-[#F3F5F4] px-3.5 text-sm text-[#0B1215] placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <button
            type="submit"
            disabled={!inviteInput.trim()}
            className="flex min-h-[46px] shrink-0 items-center justify-center gap-1 rounded-xl bg-[#0B1215] px-4 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-35"
          >
            Open
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>

      {/* Built-in Sample Template Card */}
      <div className="rounded-3xl bg-emerald-50/75 p-4 ring-1 ring-emerald-200/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              Built-in Sample Template
            </div>
            <p className="mt-0.5 text-xs font-medium text-[#0B1215]">
              EV Manufacturing Environmental Sustainability · 50 FDM Parameters
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onStartSampleTemplate}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-[#0B1215] shadow-xs ring-1 ring-[#E6E9E4] transition hover:ring-emerald-400"
            >
              <Play className="h-3.5 w-3.5 text-emerald-600" />
              Preview
            </button>
            {user && (
              <button
                type="button"
                onClick={onOpenCreatorStudio}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
              >
                <Share2 className="h-3.5 w-3.5" />
                Publish
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Subtle Trust Footer */}
      <div className="flex items-center justify-center gap-2 pt-1 text-[11px] text-[#526067]">
        <AudioLines className="h-3.5 w-3.5 text-emerald-600" />
        <span>Zero-cost · Hybrid Voice &amp; Tap · Creator-Private Storage</span>
      </div>
    </div>
  );
}
