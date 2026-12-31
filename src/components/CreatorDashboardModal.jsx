import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Trash2,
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
  deleteSurvey,
  buildResponsesCsv,
} from '../services/supabaseClient.js';
import { downloadBlobLocally } from '../services/submitter.js';

export default function CreatorDashboardModal({
  isOpen,
  user,
  currentQuestionsConfig,
  onClose,
}) {
  const modalRef = useRef(null);
  const closeBtnRef = useRef(null);
  const previouslyFocusedRef = useRef(null);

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

  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // Accessible modal lifecycle: body scroll lock, Escape-to-close, focus trap, focus return
  useEffect(() => {
    if (!isOpen) return undefined;

    previouslyFocusedRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const raf = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusables = modalRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocusedRef.current?.focus?.();
    };
  }, [isOpen, onClose]);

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

  // Preserved direct PDF / Audio download handler verbatim for external browser compatibility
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

  const handleConfirmDeleteSurvey = async (survey) => {
    if (deletingId) return;
    setDeletingId(survey.id);
    setError('');
    try {
      await deleteSurvey(survey.id);
      setSurveys((prev) => prev.filter((s) => s.id !== survey.id));
      if (selectedSurvey?.id === survey.id) {
        setSelectedSurvey(null);
        setResponses([]);
      }
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err?.message || 'Failed to delete survey.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-light-on-surface/50 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="Creator Studio"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[16px] sm:rounded-[12px] border border-light-outline bg-light-surface-container-lowest"
      >
        {/* Sticky Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 border-b border-light-outline bg-light-surface-container-lowest px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] border border-light-primary bg-light-primary-container text-light-on-primary-container"
              aria-hidden="true"
            >
              <Share2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <span className="block font-mono text-[11px] font-medium text-light-on-surface-variant">
                CREATOR STUDIO · PRIVATE STORAGE
              </span>
              <h2 className="truncate font-headline text-lg font-bold text-light-on-surface">
                {selectedSurvey ? 'Survey Responses' : 'Shareable Links & Responses'}
              </h2>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close Creator Studio"
            className="inline-flex h-12 w-12 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-[6px] border border-light-outline bg-light-surface-container-lowest text-light-on-surface hover:border-light-outline-strong"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-[8px] border border-light-on-error-container/25 bg-light-error-container p-3 text-xs text-light-on-error-container"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 rounded-[8px] border border-light-success/25 bg-light-success-container p-3 text-xs text-light-on-success-container">
              {infoMsg}
            </div>
          )}

          {/* Signed-out Auth View */}
          {!user ? (
            <div className="mx-auto max-w-md space-y-4">
              <div className="flex items-start gap-2.5 rounded-[8px] border border-light-primary bg-light-primary-container p-3.5 text-xs text-light-on-primary-container">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Sign in as a <strong>survey creator</strong> to publish private{' '}
                  <code className="font-mono">/s/...</code> links. Only your account can read
                  responses and download PDFs &amp; audio clips.
                </span>
              </div>

              <button
                type="button"
                disabled={authBusy}
                onClick={handleGoogleLogin}
                className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-[8px] border border-light-primary bg-light-primary px-4 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container disabled:bg-light-disabled-bg disabled:border-light-outline disabled:text-light-on-disabled"
              >
                {authBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <span className="font-mono text-sm font-bold">G</span>
                )}
                <span>Continue with Google</span>
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-light-outline" />
                <span className="mx-3 font-mono text-[11px] font-medium text-light-on-surface-variant">
                  OR EMAIL
                </span>
                <div className="flex-grow border-t border-light-outline" />
              </div>

              <form onSubmit={handleEmailAuth} className="space-y-3">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="min-h-[48px] w-full rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3.5 font-body text-sm text-light-on-surface focus:border-light-primary"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 characters)"
                  className="min-h-[48px] w-full rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3.5 font-body text-sm text-light-on-surface focus:border-light-primary"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-4 font-label text-sm font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary disabled:opacity-50"
                >
                  {authMode === 'signup' ? 'Create Creator Account' : 'Sign In with Email'}
                </button>
              </form>

              <p className="text-center font-body text-xs text-light-on-surface-variant">
                {authMode === 'signin' ? (
                  <>
                    New creator?{' '}
                    <button
                      type="button"
                      onClick={() => setAuthMode('signup')}
                      className="font-semibold text-light-primary underline"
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
                      className="font-semibold text-light-primary underline"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </p>
            </div>
          ) : selectedSurvey ? (
            /* Survey Responses Detail View */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSurvey(null)}
                  className="inline-flex min-h-[48px] sm:min-h-[40px] items-center gap-1.5 rounded-[6px] border border-light-outline bg-light-surface px-3 font-label text-xs font-semibold text-light-on-surface hover:border-light-primary hover:text-light-primary"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back to My Surveys</span>
                </button>

                {responses.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex min-h-[48px] sm:min-h-[40px] items-center gap-1.5 rounded-[8px] border border-light-primary bg-light-primary px-3.5 font-label text-xs font-semibold text-light-on-primary hover:bg-light-on-primary-container"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="font-mono-tabular">Export CSV ({responses.length})</span>
                  </button>
                )}
              </div>

              <div className="rounded-[8px] border border-light-outline bg-light-surface p-3.5">
                <h3 className="font-title text-sm font-semibold text-light-on-surface">
                  {selectedSurvey.title}
                </h3>
                <p className="mt-0.5 break-all font-mono text-xs text-light-on-surface-variant">
                  /s/{selectedSurvey.slug}
                </p>
              </div>

              {loadingResponses ? (
                <div className="flex items-center justify-center py-10 text-light-on-surface-variant">
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                </div>
              ) : responses.length === 0 ? (
                <div className="rounded-[8px] border border-light-outline bg-light-surface p-6 text-center font-body text-xs text-light-on-surface-variant">
                  No responses yet. Share your link to start collecting verified voice &amp; tap
                  submissions.
                </div>
              ) : (
                <>
                  {/* Mobile Card Stack (< 768px) — zero horizontal overflow at 390px */}
                  <ul className="space-y-2.5 md:hidden">
                    {responses.map((r) => (
                      <li
                        key={r.id}
                        className="rounded-[8px] border border-light-outline bg-light-surface p-3.5 text-xs space-y-2.5"
                      >
                        <div className="min-w-0">
                          <p className="font-title text-sm font-semibold text-light-on-surface">
                            {r.respondent_name || 'Anonymous'}{' '}
                            {r.expert_id ? (
                              <span className="font-mono text-xs font-normal text-light-on-surface-variant">
                                ({r.expert_id})
                              </span>
                            ) : null}
                          </p>
                          {r.respondent_email && (
                            <p className="mt-0.5 break-all font-mono text-xs font-medium text-light-on-primary-container">
                              {r.respondent_email}
                            </p>
                          )}
                          <p className="mt-1 font-body text-light-on-surface-variant">
                            {r.organization || 'No org'} ·{' '}
                            <span className="font-mono-tabular">
                              {new Date(r.submitted_at).toLocaleString()}
                            </span>
                          </p>
                          <p className="mt-1 font-mono-tabular text-[11px] text-light-on-surface-variant">
                            Voice: {r.mode_summary?.voiceCount ?? 0} · Tap:{' '}
                            {r.mode_summary?.manualCount ?? 0}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {r.pdf_path && (
                            <button
                              type="button"
                              onClick={() => handleDownloadFile(r.pdf_path, r.respondent_name, 'pdf')}
                              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3 font-label text-xs font-semibold text-light-on-surface hover:border-light-primary hover:text-light-primary"
                            >
                              <FileText className="h-4 w-4 text-light-primary" aria-hidden="true" />
                              <span>Download PDF</span>
                            </button>
                          )}
                          {r.audio_path && (
                            <button
                              type="button"
                              onClick={() =>
                                handleDownloadFile(r.audio_path, r.respondent_name, 'audio')
                              }
                              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3 font-label text-xs font-semibold text-light-on-surface hover:border-light-primary hover:text-light-primary"
                            >
                              <Headphones className="h-4 w-4 text-light-primary" aria-hidden="true" />
                              <span>Download Audio</span>
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Desktop Swiss Table (>= 768px) */}
                  <div className="hidden md:block overflow-hidden rounded-[8px] border border-light-outline">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-light-outline bg-light-surface-container-low font-mono text-[11px] font-semibold text-light-on-surface-variant">
                          <th className="px-3 py-2.5">RESPONDENT</th>
                          <th className="px-3 py-2.5">MODE</th>
                          <th className="px-3 py-2.5">SUBMITTED</th>
                          <th className="px-3 py-2.5 text-right">FILES</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline bg-light-surface-container-lowest text-xs">
                        {responses.map((r) => (
                          <tr key={r.id} className="hover:bg-light-surface">
                            <td className="px-3 py-2.5">
                              <p className="font-title font-semibold text-light-on-surface">
                                {r.respondent_name || 'Anonymous'}
                              </p>
                              {r.respondent_email && (
                                <p className="break-all font-mono text-[11px] text-light-on-primary-container">
                                  {r.respondent_email}
                                </p>
                              )}
                              <p className="text-[11px] text-light-on-surface-variant">
                                {r.organization || 'No org'}
                              </p>
                            </td>
                            <td className="px-3 py-2.5 font-mono-tabular text-light-on-surface-variant">
                              V:{r.mode_summary?.voiceCount ?? 0} / T:{r.mode_summary?.manualCount ?? 0}
                            </td>
                            <td className="px-3 py-2.5 font-mono-tabular text-[11px] text-light-on-surface-variant">
                              {new Date(r.submitted_at).toLocaleString()}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {r.pdf_path && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDownloadFile(r.pdf_path, r.respondent_name, 'pdf')
                                    }
                                    className="inline-flex min-h-[36px] items-center gap-1 rounded-[6px] border border-light-outline bg-light-surface px-2.5 font-label text-xs font-semibold text-light-on-surface hover:border-light-primary hover:text-light-primary"
                                  >
                                    <FileText className="h-3.5 w-3.5 text-light-primary" aria-hidden="true" />
                                    <span>PDF</span>
                                  </button>
                                )}
                                {r.audio_path && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDownloadFile(r.audio_path, r.respondent_name, 'audio')
                                    }
                                    className="inline-flex min-h-[36px] items-center gap-1 rounded-[6px] border border-light-outline bg-light-surface px-2.5 font-label text-xs font-semibold text-light-on-surface hover:border-light-primary hover:text-light-primary"
                                  >
                                    <Headphones className="h-3.5 w-3.5 text-light-primary" aria-hidden="true" />
                                    <span>Audio</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          ) : (
            /* Signed-in Creator Dashboard */
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-light-primary bg-light-primary-container px-3.5 py-2.5 text-xs">
                <span className="min-w-0 break-all font-mono font-medium text-light-on-primary-container">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="inline-flex min-h-[48px] sm:min-h-[34px] shrink-0 items-center gap-1.5 rounded-[6px] border border-light-outline bg-light-surface-container-lowest px-3 font-label text-xs font-semibold text-light-on-surface hover:border-light-outline-strong"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>

              {/* Publish Currently Active Survey */}
              <div className="rounded-[12px] border border-light-outline bg-light-surface p-4">
                <span className="block font-mono text-[11px] font-medium text-light-on-surface-variant">
                  READY TO PUBLISH
                </span>
                <p className="mt-1 font-title text-sm font-semibold text-light-on-surface">
                  {currentQuestionsConfig?.title}
                </p>
                <p className="mt-1 font-body text-xs text-light-on-surface-variant">
                  Generates a dedicated <code className="font-mono">/s/...</code> link. Gmail
                  verification is enforced and responses stay private to your account.
                </p>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={handlePublishCurrent}
                  className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[8px] border border-light-primary bg-light-primary px-4 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container disabled:bg-light-disabled-bg disabled:border-light-outline disabled:text-light-on-disabled"
                >
                  {publishing ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Publish &amp; Copy Shareable Link</span>
                </button>
              </div>

              {/* My Published Surveys */}
              <div>
                <h3 className="mb-2.5 font-mono text-xs font-semibold uppercase tracking-wide text-light-on-surface-variant">
                  My Published Surveys ({surveys.length})
                </h3>
                {loadingSurveys ? (
                  <div className="flex justify-center py-6 text-light-on-surface-variant">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  </div>
                ) : surveys.length === 0 ? (
                  <p className="rounded-[8px] border border-light-outline bg-light-surface p-5 text-center font-body text-xs text-light-on-surface-variant">
                    You haven&apos;t published any surveys yet. Click above to generate your first
                    shareable link.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {surveys.map((s) => (
                      <li
                        key={s.id}
                        className="rounded-[8px] border border-light-outline bg-light-surface-container-lowest p-4 text-xs"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="font-title text-sm font-semibold text-light-on-surface">
                              {s.title}
                            </p>
                            <p className="mt-0.5 break-all font-mono text-xs text-light-on-surface-variant">
                              /s/{s.slug}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(s)}
                            className={`shrink-0 min-h-[36px] rounded-[6px] border px-2.5 font-mono text-[11px] font-semibold transition-colors ${
                              s.is_active
                                ? 'border-light-success/30 bg-light-success-container text-light-on-success-container'
                                : 'border-light-outline bg-light-muted-surface text-light-on-muted-surface'
                            }`}
                          >
                            {s.is_active ? 'ACTIVE' : 'CLOSED'}
                          </button>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyLink(s.slug)}
                            className="inline-flex min-h-[48px] sm:min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-[8px] border border-light-outline-strong bg-light-surface px-3.5 font-label text-xs font-semibold text-light-on-surface hover:border-light-primary hover:text-light-primary"
                          >
                            {copiedSlug === s.slug ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-light-success" aria-hidden="true" />
                                <span>Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Copy Link</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenResponses(s)}
                            className="inline-flex min-h-[48px] sm:min-h-[40px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-[8px] border border-light-primary bg-light-primary px-3.5 font-label text-xs font-semibold text-light-on-primary hover:bg-light-on-primary-container"
                          >
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              View Responses
                              {typeof s.responseCount === 'number' ? ` (${s.responseCount})` : ''}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(deletingId)}
                            onClick={() => {
                              setError('');
                              setConfirmDeleteId(confirmDeleteId === s.id ? null : s.id);
                            }}
                            aria-label={`Delete survey ${s.title}`}
                            className="inline-flex min-h-[48px] sm:min-h-[40px] items-center justify-center gap-1.5 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-3 font-label text-xs font-semibold text-light-on-error-container hover:border-light-on-error-container hover:bg-light-error-container disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>

                        {/* 2-Step Destructive Confirmation (Tactile Swiss AAA error tokens) */}
                        {confirmDeleteId === s.id && (
                          <div
                            role="alert"
                            className="mt-3 rounded-[8px] border border-light-on-error-container/25 bg-light-error-container p-3.5 text-light-on-error-container"
                          >
                            <p className="font-title text-xs font-semibold">
                              Permanently delete this survey?
                            </p>
                            <p className="mt-1 font-body text-xs">
                              This will permanently remove{' '}
                              <strong className="font-mono-tabular">
                                {s.responseCount ?? 0}
                              </strong>{' '}
                              submitted response{(s.responseCount ?? 0) === 1 ? '' : 's'} and all
                              associated PDF &amp; audio files from storage. This cannot be undone.
                            </p>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={deletingId === s.id}
                                onClick={() => handleConfirmDeleteSurvey(s)}
                                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-[8px] border border-light-on-secondary-container bg-light-on-secondary-container px-4 font-label text-xs font-semibold text-light-on-secondary hover:opacity-95 disabled:bg-light-disabled-bg disabled:border-light-outline disabled:text-light-on-disabled"
                              >
                                {deletingId === s.id ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                    <span>Deleting…</span>
                                  </>
                                ) : (
                                  <>
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Confirm Permanent Delete</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === s.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className="inline-flex min-h-[48px] items-center justify-center rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-4 font-label text-xs font-semibold text-light-on-surface hover:border-light-primary disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
