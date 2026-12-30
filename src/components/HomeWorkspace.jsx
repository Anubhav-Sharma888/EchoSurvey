import React, { useState } from 'react';
import {
  FileUp,
  Share2,
  Link2,
  ArrowRight,
  Mic,
  ShieldCheck,
  Sparkles,
  LogOut,
  Users,
  Play,
  Loader2,
  AlertCircle,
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
    // Accept either a full URL (https://.../s/my-slug) or bare slug (my-slug)
    const match = raw.match(/\/s\/([a-zA-Z0-9_-]+)/);
    const slug = match ? match[1] : raw.replace(/[^a-zA-Z0-9_-]/g, '');
    if (slug) {
      onOpenSlugLink(slug);
    }
  };

  return (
    <div className="space-y-5">
      {/* Hero / Blank Workspace Welcome Card */}
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
          <Mic className="h-3.5 w-3.5" />
          Voice-Verified Survey Studio
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          Turn any PDF or Word questionnaire into a voice-verified survey.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Upload your questionnaire to generate a hands-free voice + tap survey link, share it via
          WhatsApp or email, and collect Gmail-verified responses with checked PDFs &amp; audio
          proof — privately in your own workspace.
        </p>

        {authError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-800 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{authError}</span>
          </div>
        )}

        {/* Primary Creator Actions */}
        {!user ? (
          <div className="mt-5 space-y-3">
            <button
              type="button"
              disabled={authBusy}
              onClick={handleGoogleSignIn}
              className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50"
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
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign in with Email Instead
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950 ring-1 ring-emerald-200">
              <span className="truncate">
                Signed in as <strong>{user.email}</strong>
              </span>
              <button
                type="button"
                onClick={() => signOut()}
                className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-800 hover:text-rose-600"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={onOpenImportModal}
                className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <FileUp className="h-4 w-4" />
                Upload PDF / Word Survey
              </button>

              <button
                type="button"
                onClick={onOpenCreatorStudio}
                className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800"
              >
                <Users className="h-4 w-4" />
                My Surveys &amp; Responses
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Have an Invite Link Card (for respondents) */}
      <form
        onSubmit={handleOpenInvite}
        className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Link2 className="h-4 w-4 text-emerald-600" />
          Have a Survey Invite Link?
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Paste the link or code shared with you via WhatsApp or email to verify your Gmail and
          begin.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            placeholder="Paste survey link (e.g. .../s/ev-survey-abc123)"
            className="min-h-[46px] flex-1 rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!inviteInput.trim()}
            className="flex min-h-[46px] shrink-0 items-center justify-center gap-1 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-40"
          >
            Open
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>

      {/* Optional Built-in Sample Template Card */}
      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              Built-in Sample Template
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              EV Manufacturing Environmental Sustainability (50-Parameter FDM Expert Questionnaire)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onStartSampleTemplate}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-emerald-400 hover:text-emerald-700"
            >
              <Play className="h-3.5 w-3.5" />
              Preview / Take Sample
            </button>
            {user && (
              <button
                type="button"
                onClick={onOpenCreatorStudio}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Share2 className="h-3.5 w-3.5" />
                Publish Sample
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
