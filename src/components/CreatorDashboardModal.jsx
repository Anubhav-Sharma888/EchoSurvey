import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  LogOut,
  Share2,
  Copy,
  Check,
  FileText,
  Headphones,
  Download,
  Users,
  Plus,
  Loader2,
  ArrowLeft,
  Lock,
  AlertCircle,
} from 'lucide-react';
import {
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  signOut,
  publishSurvey,
  fetchCreatorSurveys,
  fetchSurveyResponses,
  downloadStorageFile,
  toggleSurveyActive,
  buildResponsesCsv,
} from '../services/supabaseClient.js';
import { downloadBlobLocally } from '../services/submitter.js';

export default function CreatorDashboardModal({
  isOpen,
  user,
  currentQuestionsConfig,
  onClose,
}) {
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const [surveys, setSurveys] = useState([]);
  const [loadingSurveys, setLoadingSurveys] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState('');

  const [selectedSurvey, setSelectedSurvey] = useState(null);
  const [responses, setResponses] = useState([]);
  const [loadingResponses, setLoadingResponses] = useState(false);

  const loadMySurveys = useCallback(async () => {
    if (!user?.id) return;
    setLoadingSurveys(true);
    setError('');
    try {
      const list = await fetchCreatorSurveys(user.id);
      setSurveys(list);
    } catch (err) {
      setError(err?.message || 'Could not load your surveys.');
    } finally {
      setLoadingSurveys(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (isOpen && user?.id) {
      loadMySurveys();
    }
  }, [isOpen, user?.id, loadMySurveys]);

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setAuthBusy(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err?.message || 'Google sign-in is not enabled yet in Supabase Auth.');
      setAuthBusy(false);
    }
  };

  const handleEmailAuth = async (e) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) {
      setError('Enter a valid email and a password of at least 6 characters.');
      return;
    }
    setAuthBusy(true);
    setError('');
    setInfoMsg('');
    try {
      if (authMode === 'signup') {
        const res = await signUpWithEmail(email, password);
        if (!res.session) {
          setInfoMsg('Account created! Check your email to confirm, or sign in once confirmed.');
        }
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePublishCurrent = async () => {
    if (!user?.id || !currentQuestionsConfig) return;
    setPublishing(true);
    setError('');
    try {
      const created = await publishSurvey({
        title: currentQuestionsConfig.title,
        questionsConfig: currentQuestionsConfig,
        creatorId: user.id,
      });
      setSurveys((prev) => [created, ...prev]);
      const shareUrl = `${window.location.origin}/s/${created.slug}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedSlug(created.slug);
        setTimeout(() => setCopiedSlug(''), 2500);
      } catch {
        // clipboard optional
      }
    } catch (err) {
      setError(err?.message || 'Failed to publish survey.');
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyLink = async (slug) => {
    const shareUrl = `${window.location.origin}/s/${slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug(''), 2000);
    } catch {
      window.prompt('Copy this shareable survey link:', shareUrl);
    }
  };

  const handleOpenResponses = async (survey) => {
    setSelectedSurvey(survey);
    setLoadingResponses(true);
    setError('');
    try {
      const rows = await fetchSurveyResponses(survey.id);
      setResponses(rows);
    } catch (err) {
      setError(err?.message || 'Failed to load responses.');
    } finally {
      setLoadingResponses(false);
    }
  };

  const handleDownloadFile = async (path, respondentName, kind = 'pdf') => {
    if (!path) return;
    setError('');
    try {
      const blob = await downloadStorageFile(path);
      if (!blob) throw new Error('File could not be retrieved.');
      const safeName = (respondentName || 'respondent')
        .replace(/[^a-z0-9]+/gi, '_')
        .toLowerCase();
      const ext =
        kind === 'pdf'
          ? 'pdf'
          : path.endsWith('.m4a') || blob.type?.includes('mp4')
            ? 'm4a'
            : 'webm';
      const typedBlob =
        kind === 'pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob;
      downloadBlobLocally(typedBlob, `${safeName}_${kind}.${ext}`);
    } catch (err) {
      setError(err?.message || 'Failed to download file.');
    }
  };

  const handleExportCsv = () => {
    if (!selectedSurvey || responses.length === 0) return;
    const csv = buildResponsesCsv(responses, selectedSurvey.questions_config);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    downloadBlobLocally(blob, `${selectedSurvey.slug}_responses.csv`);
  };

  const handleToggleActive = async (survey) => {
    try {
      const updated = await toggleSurveyActive(survey.id, !survey.is_active);
      setSurveys((prev) =>
        prev.map((s) => (s.id === survey.id ? { ...s, is_active: updated.is_active } : s))
      );
    } catch (err) {
      setError(err?.message || 'Could not update survey status.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Creator Studio"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Creator Studio</h2>
              <p className="text-[11px] text-slate-500">
                Publish private shareable links &amp; collect responses only you can view
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Creator Studio"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-800 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800 ring-1 ring-emerald-200">
            {infoMsg}
          </div>
        )}

        {/* Signed-out Auth View */}
        {!user ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Only <strong>survey creators</strong> sign in. Respondents opening your{' '}
                <code>/s/...</code> link never need an account, and only your account can view their
                PDFs &amp; audio clips.
              </span>
            </div>

            <button
              type="button"
              disabled={authBusy}
              onClick={handleGoogleLogin}
              className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 disabled:opacity-50"
            >
              {authBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <span className="font-bold text-emerald-600">G</span>
              )}
              Continue with Google
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="mx-3 text-[11px] font-medium text-slate-400">or email</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 characters)"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={authBusy}
                className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {authMode === 'signup' ? 'Create Creator Account' : 'Sign In'}
              </button>
            </form>

            <p className="text-center text-xs text-slate-500">
              {authMode === 'signin' ? (
                <>
                  New creator?{' '}
                  <button
                    type="button"
                    onClick={() => setAuthMode('signup')}
                    className="font-semibold text-emerald-700 underline"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => setAuthMode('signin')}
                    className="font-semibold text-emerald-700 underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </p>
          </div>
        ) : selectedSurvey ? (
          /* Survey Responses Detail View */
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedSurvey(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to My Surveys
              </button>

              {responses.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV ({responses.length})
                </button>
              )}
            </div>

            <div>
              <h3 className="text-sm font-bold text-slate-900">{selectedSurvey.title}</h3>
              <p className="text-xs text-slate-500">
                Link: <code>/s/{selectedSurvey.slug}</code>
              </p>
            </div>

            {loadingResponses ? (
              <div className="flex items-center justify-center py-8 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : responses.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                No responses yet. Share your link to start collecting voice &amp; tap submissions!
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {responses.map((r) => (
                  <li key={r.id} className="p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">
                          {r.respondent_name || 'Anonymous'}{' '}
                          {r.expert_id ? (
                            <span className="font-normal text-slate-500">({r.expert_id})</span>
                          ) : null}
                        </p>
                        {r.respondent_email && (
                          <p className="font-medium text-emerald-700">{r.respondent_email}</p>
                        )}
                        <p className="text-slate-500">
                          {r.organization || 'No org'} ·{' '}
                          {new Date(r.submitted_at).toLocaleString()}
                        </p>
                        <p className="mt-1 text-[11px] text-emerald-700">
                          Voice: {r.mode_summary?.voiceCount ?? 0} · Tap:{' '}
                          {r.mode_summary?.manualCount ?? 0}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {r.pdf_path && (
                          <button
                            type="button"
                            onClick={() => handleDownloadFile(r.pdf_path, r.respondent_name, 'pdf')}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <FileText className="h-3.5 w-3.5 text-emerald-600" />
                            PDF
                          </button>
                        )}
                        {r.audio_path && (
                          <button
                            type="button"
                            onClick={() => handleDownloadFile(r.audio_path, r.respondent_name, 'audio')}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Headphones className="h-3.5 w-3.5 text-emerald-600" />
                            Audio
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          /* Signed-in Creator Dashboard */
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
              <span className="truncate font-medium text-slate-700">
                Signed in as <strong>{user.email}</strong>
              </span>
              <button
                type="button"
                onClick={() => signOut()}
                className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-rose-600"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>

            {/* Publish Currently Active Survey */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <p className="text-xs font-semibold text-emerald-900">
                Ready to share: {currentQuestionsConfig?.title}
              </p>
              <p className="mt-1 text-[11px] text-emerald-800">
                Creates a unique <code>/s/...</code> link. Responses go privately to your account
                only.
              </p>
              <button
                type="button"
                disabled={publishing}
                onClick={handlePublishCurrent}
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {publishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Publish &amp; Copy Shareable Link
              </button>
            </div>

            {/* My Published Surveys */}
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                My Published Surveys
              </h3>
              {loadingSurveys ? (
                <div className="flex justify-center py-6 text-slate-400">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : surveys.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                  You haven&apos;t published any surveys yet. Click the button above to generate
                  your first link!
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {surveys.map((s) => (
                    <li
                      key={s.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-slate-900">{s.title}</p>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                            /s/{s.slug}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(s)}
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            s.is_active
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {s.is_active ? 'Active' : 'Closed'}
                        </button>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyLink(s.slug)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {copiedSlug === s.slug ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Copied!
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy Link
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenResponses(s)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 font-semibold text-white hover:bg-slate-800"
                        >
                          <Users className="h-3.5 w-3.5" />
                          View Responses
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
