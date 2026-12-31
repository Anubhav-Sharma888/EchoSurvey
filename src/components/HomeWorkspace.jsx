import React, { useState } from 'react';
import {
  FileUp,
  Share2,
  ArrowRight,
  ShieldCheck,
  LogOut,
  FolderOpen,
  ExternalLink,
  Loader2,
  AlertCircle,
  Paperclip,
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
    <div className="flex flex-col gap-8">
      {/* Editorial Hero (Matches Stitch HomeWorkspaceHub.html) */}
      <section className="max-w-[760px] flex flex-col gap-3">
        <span className="font-mono text-xs font-medium tracking-wide text-light-on-surface-variant">
          TACTILE SWISS RESEARCH INSTRUMENT · HYBRID VOICE &amp; TAP
        </span>
        <h1 className="font-headline text-[28px] leading-[34px] lg:text-[36px] lg:leading-[44px] font-bold tracking-[-0.3px] lg:tracking-[-0.5px] text-light-on-surface text-balance">
          Turn any PDF or Word survey into a hands-free voice interview.
        </h1>
        <p className="font-body text-base leading-6 text-light-on-surface-variant text-pretty">
          Import multi-parameter Delphi questionnaires, collect Gmail-verified audio proof, and
          export schema-checked PDF reports.
        </p>
      </section>

      {authError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[8px] border border-light-on-error-container/20 bg-light-error-container p-3.5 text-sm text-light-on-error-container"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{authError}</span>
        </div>
      )}

      {/* Side-by-Side Persona Split: Creators (7 cols) vs. Invited Experts (5 cols) */}
      <section
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
        aria-label="Workspace actions by role"
      >
        {/* Left Card (7 cols): For Creators */}
        <article className="lg:col-span-7 h-full rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5 sm:p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-[6px] border border-light-primary bg-light-primary-container px-2.5 py-1 font-mono text-xs font-medium text-light-on-primary-container">
                  FOR CREATORS
                </span>
                <h2 className="font-headline text-xl font-bold text-light-on-surface">
                  Build or Import a Survey
                </h2>
              </div>

              <button
                type="button"
                onClick={onOpenCreatorStudio}
                className="inline-flex min-h-[48px] sm:min-h-[40px] items-center gap-1.5 rounded-[6px] border border-light-outline bg-light-surface-container-lowest px-3 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
              >
                <FolderOpen className="h-4 w-4" aria-hidden="true" />
                <span>My Surveys</span>
              </button>
            </header>

            {/* Signed-in status bar OR Creator Sign-in CTA */}
            {!user ? (
              <div className="rounded-[8px] border border-light-outline bg-light-surface p-4 flex flex-col gap-3">
                <p className="font-body text-sm text-light-on-surface-variant">
                  Sign in as a survey creator to publish private shareable{' '}
                  <span className="font-mono text-xs text-light-on-surface">/s/...</span> links and
                  collect responses in Creator-Private Storage.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleGoogleSignIn}
                    className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[8px] border border-light-primary bg-light-primary px-4 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container disabled:bg-light-disabled-bg disabled:border-light-outline disabled:text-light-on-disabled"
                  >
                    {authBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>Sign in with Google</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenCreatorStudio}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-4 font-label text-sm font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
                  >
                    <span>Sign in with Email</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-light-primary bg-light-primary-container px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck
                    className="h-4 w-4 shrink-0 text-light-on-primary-container"
                    aria-hidden="true"
                  />
                  <span className="truncate font-mono text-xs font-medium text-light-on-primary-container">
                    {user.email}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="inline-flex min-h-[48px] sm:min-h-[32px] items-center gap-1.5 rounded-[6px] border border-light-outline bg-light-surface-container-lowest px-2.5 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-outline-strong"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            )}

            {/* Drag-and-Drop / Upload PDF or Word Questionnaire Zone */}
            <div className="rounded-[12px] border-2 border-dashed border-light-outline-strong bg-light-surface-container-low p-5 sm:p-6 flex flex-col items-center text-center gap-3.5">
              <span
                className="inline-flex h-12 w-12 items-center justify-center rounded-[6px] border border-light-outline bg-light-surface-container-lowest text-light-primary"
                aria-hidden="true"
              >
                <FileUp className="h-6 w-6" />
              </span>

              <div className="flex flex-col gap-1">
                <p className="font-title text-base font-semibold text-light-on-surface">
                  Upload PDF / Word Questionnaire
                </p>
                <p className="font-body text-sm text-light-on-surface-variant text-pretty">
                  Select a <span className="font-mono text-xs">.pdf</span>,{' '}
                  <span className="font-mono text-xs">.docx</span>,{' '}
                  <span className="font-mono text-xs">.txt</span>, or{' '}
                  <span className="font-mono text-xs">.json</span> file to auto-detect Likert,
                  Yes/No, and short-text parameters.
                </p>
              </div>

              <button
                type="button"
                onClick={onOpenImportModal}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-5 font-label text-sm font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
              >
                <Paperclip className="h-4 w-4" aria-hidden="true" />
                <span>Select PDF or Word File</span>
              </button>
            </div>
          </div>

          {/* Built-in Sample Template Card */}
          <div className="rounded-[12px] border border-light-outline bg-light-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="font-mono text-xs font-medium text-light-on-surface-variant">
                BUILT-IN SAMPLE TEMPLATE
              </span>
              <p className="font-title text-base font-semibold text-light-on-surface text-pretty">
                EV Manufacturing Environmental Sustainability (50 FDM Parameters)
              </p>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onStartSampleTemplate}
                className="inline-flex min-h-[48px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-[8px] border border-light-primary bg-light-primary px-4 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container"
              >
                <span>Preview &amp; Take</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              {user && (
                <button
                  type="button"
                  onClick={onOpenCreatorStudio}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-3.5 font-label text-sm font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>Publish</span>
                </button>
              )}
            </div>
          </div>
        </article>

        {/* Right Card (5 cols): For Invited Experts */}
        <article className="lg:col-span-5 h-full rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5 sm:p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-col gap-5">
            <header className="flex flex-col gap-2">
              <div>
                <span className="inline-block rounded-[6px] border border-light-outline bg-light-muted-surface px-2.5 py-1 font-mono text-xs font-medium text-light-on-muted-surface">
                  FOR INVITED EXPERTS
                </span>
              </div>
              <h2 className="font-headline text-xl font-bold text-light-on-surface">
                Have a Survey Invite Link?
              </h2>
              <p className="font-body text-sm text-light-on-surface-variant text-pretty">
                Paste your panel link or short code shared via WhatsApp or email to resume a saved
                draft or start a voice-verified evaluation.
              </p>
            </header>

            <form
              id="invite-link-form"
              onSubmit={handleOpenInvite}
              className="flex flex-col gap-4"
            >
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  Survey Link or Code
                </span>
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  placeholder=".../s/ev-survey-abc"
                  className="min-h-[48px] w-full rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3 py-2 font-mono text-sm font-medium text-light-on-surface placeholder:text-light-on-surface-variant/60 focus:border-light-primary"
                />
              </label>

              <div className="rounded-[6px] border border-light-primary bg-light-primary-container p-3 flex items-start gap-2.5">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-light-on-primary-container"
                  aria-hidden="true"
                />
                <p className="font-body text-sm text-light-on-primary-container text-pretty">
                  Gmail verification is required before submitting. Responses stay isolated in
                  Creator-Private Storage.
                </p>
              </div>
            </form>
          </div>

          <button
            type="submit"
            form="invite-link-form"
            disabled={!inviteInput.trim()}
            className="w-full inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[8px] border border-light-primary bg-light-primary px-5 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container disabled:cursor-not-allowed disabled:border-light-outline disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span>Open Survey</span>
          </button>
        </article>
      </section>
    </div>
  );
}
