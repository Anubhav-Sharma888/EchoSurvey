import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Download,
  Mic,
  Square,
  Send,
  RefreshCw,
  Edit3,
  FileText,
  Headphones,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import { AudioProofRecorder } from '../engine/audioRecorder.js';
import { generateCheckedPdf } from '../engine/pdfGenerator.js';
import { submitSurveyBundle, downloadBlobLocally } from '../services/submitter.js';
import { submitResponseToSupabase } from '../services/supabaseClient.js';

const VERIFICATION_SECONDS = 10;

function formatCountdown(secs) {
  const s = Math.max(0, Number(secs) || 0);
  return `00:${String(s).padStart(2, '0')}`;
}

export default function ReviewSubmitScreen({
  questionsConfig,
  flatItems,
  surveyPayload,
  remoteSurvey = null,
  respondentUser = null,
  sessionAudioRecorder,
  onJumpToItem,
  onBackToSurvey,
  onClearDraftAfterSubmit,
}) {
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [submitResult, setSubmitResult] = useState(null);
  const [submitError, setSubmitError] = useState('');
  const [generatedPdf, setGeneratedPdf] = useState(null);
  const [exportedAudio, setExportedAudio] = useState(null);

  // Optional 10-second spoken verification clip state
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [clipSecondsLeft, setClipSecondsLeft] = useState(VERIFICATION_SECONDS);
  const [verificationClip, setVerificationClip] = useState(null);
  const clipRecorderRef = useRef(null);
  const clipTimerRef = useRef(null);

  const requiredItems = flatItems.filter((f) => f.item.required);
  const unansweredRequired = requiredItems.filter((f) => !surveyPayload.responses[f.item.id]);
  const ratedRequiredCount = requiredItems.length - unansweredRequired.length;
  const isTapOnly = surveyPayload.modeSummary.voiceCount === 0;

  // Safe unmount cleanup for active verification clip recorder
  useEffect(() => {
    return () => {
      if (clipTimerRef.current) {
        clearInterval(clipTimerRef.current);
        clipTimerRef.current = null;
      }
      if (clipRecorderRef.current) {
        const rec = clipRecorderRef.current;
        clipRecorderRef.current = null;
        rec.stopAndExport?.().catch?.(() => {});
      }
    };
  }, []);

  const stopVerificationClip = async () => {
    if (clipTimerRef.current) {
      clearInterval(clipTimerRef.current);
      clipTimerRef.current = null;
    }
    setIsRecordingClip(false);
    if (clipRecorderRef.current) {
      const rec = clipRecorderRef.current;
      clipRecorderRef.current = null;
      try {
        const result = await rec.stopAndExport();
        setVerificationClip(result);
      } catch {
        // ignore stop errors
      }
    }
  };

  const startVerificationClip = () => {
    setVerificationClip(null);
    setClipSecondsLeft(VERIFICATION_SECONDS);
    const recorder = new AudioProofRecorder();
    clipRecorderRef.current = recorder;
    recorder.start();
    setIsRecordingClip(true);

    let remaining = VERIFICATION_SECONDS;
    clipTimerRef.current = setInterval(() => {
      remaining -= 1;
      setClipSecondsLeft(remaining);
      if (remaining <= 0) {
        stopVerificationClip();
      }
    }, 1000);
  };

  const handleSafeJump = async (flatIdx) => {
    if (isRecordingClip || clipRecorderRef.current) {
      await stopVerificationClip();
    }
    onJumpToItem(flatIdx);
  };

  const handleSafeBack = async () => {
    if (isRecordingClip || clipRecorderRef.current) {
      await stopVerificationClip();
    }
    onBackToSurvey();
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || submitting) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError('');

    try {
      if (isRecordingClip || clipRecorderRef.current) {
        await stopVerificationClip();
      }

      const orderedItemIds = flatItems
        .map((f) => f.item.id)
        .filter((id) => id !== 'additional_comments');

      const finalPayload = {
        ...surveyPayload,
        surveyTitle: questionsConfig?.shortTitle || questionsConfig?.title || 'Responses',
        itemIds: orderedItemIds,
        submittedAt: new Date().toISOString(),
      };

      // 1. Generate checked PDF
      const pdfResult = await generateCheckedPdf(finalPayload, questionsConfig);
      setGeneratedPdf(pdfResult);

      // 2. Export audio (prefer verification clip if recorded, else session audio if consented)
      let audioResult = verificationClip || exportedAudio;
      if (!audioResult && finalPayload.consent.audio && sessionAudioRecorder) {
        try {
          audioResult = await sessionAudioRecorder.stopAndExport();
        } catch {
          audioResult = null;
        }
      }
      if (audioResult) {
        setExportedAudio(audioResult);
      }

      // 3. Submit: if opened via a shared /s/<slug> link, submit privately to creator's Supabase;
      //    otherwise fall back to Apps Script / local-only submitSurveyBundle.
      let res;
      if (remoteSurvey?.id) {
        res = await submitResponseToSupabase({
          surveyId: remoteSurvey.id,
          respondentUser,
          surveyPayload: finalPayload,
          pdfBlob: pdfResult.blob,
          audioBlob: audioResult?.blob || null,
          audioMimeType: audioResult?.mimeType || '',
        });
      } else {
        const endpointUrl = import.meta.env.VITE_SUBMIT_ENDPOINT || '';
        const bundle = {
          surveyPayload: finalPayload,
          pdf: {
            filename: pdfResult.filename,
            base64: pdfResult.base64,
          },
          audio: audioResult
            ? {
                mimeType: audioResult.mimeType,
                base64: audioResult.base64,
              }
            : null,
        };
        res = await submitSurveyBundle(bundle, endpointUrl);
      }
      setSubmitResult(res);
      onClearDraftAfterSubmit();
    } catch (err) {
      setSubmitError(
        err?.message || 'Network error while submitting survey. Your data is safe locally.'
      );
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  // Preserve direct PDF download mechanics verbatim
  const handleDownloadPdf = async () => {
    let pdf = generatedPdf;
    if (!pdf) {
      pdf = await generateCheckedPdf(
        { ...surveyPayload, submittedAt: new Date().toISOString() },
        questionsConfig
      );
      setGeneratedPdf(pdf);
    }
    downloadBlobLocally(pdf.blob, pdf.filename);
  };

  // Preserve direct Audio download mechanics verbatim
  const handleDownloadAudio = () => {
    const audio = verificationClip || exportedAudio;
    if (!audio?.blob) return;
    const ext = audio.mimeType?.includes('mp4') ? 'm4a' : 'webm';
    const dateStr = surveyPayload.profile.date || new Date().toISOString().slice(0, 10);
    downloadBlobLocally(audio.blob, `ev_fdm_audio_proof_${dateStr}.${ext}`);
  };

  return (
    <div className="space-y-4 pb-12">
      {/* Header & 3-Column Telemetry Summary (390px-safe min-w-0 + tabular-nums) */}
      <section className="rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="block font-mono text-[11px] font-medium text-light-on-surface-variant">
              STEP 3 / 3 · COMPLETION AUDIT
            </span>
            <h1 className="font-headline text-xl font-bold text-light-on-surface">
              Review &amp; Submit
            </h1>
          </div>
          <button
            type="button"
            onClick={handleSafeBack}
            className="inline-flex min-h-[48px] sm:min-h-[40px] items-center gap-1.5 rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Survey</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
          <div className="min-w-0 rounded-[8px] border border-light-outline bg-light-surface p-3">
            <div className="truncate font-mono-tabular text-base sm:text-lg font-semibold text-light-on-surface">
              {ratedRequiredCount} / {requiredItems.length}
            </div>
            <div className="mt-0.5 font-mono text-[11px] font-medium text-light-on-surface-variant">
              RATED
            </div>
          </div>

          <div className="min-w-0 rounded-[8px] border border-light-secondary/40 bg-light-secondary-container p-3">
            <div className="truncate font-mono-tabular text-base sm:text-lg font-semibold text-light-on-secondary-container">
              {surveyPayload.modeSummary.voiceCount}
            </div>
            <div className="mt-0.5 font-mono text-[11px] font-medium text-light-on-secondary-container">
              VOICE
            </div>
          </div>

          <div className="min-w-0 rounded-[8px] border border-light-primary bg-light-primary-container p-3">
            <div className="truncate font-mono-tabular text-base sm:text-lg font-semibold text-light-on-primary-container">
              {surveyPayload.modeSummary.manualCount}
            </div>
            <div className="mt-0.5 font-mono text-[11px] font-medium text-light-on-primary-container">
              TAP
            </div>
          </div>
        </div>

        {/* Pre-Export Validation Warning (strictly real unansweredRequired items) */}
        {unansweredRequired.length > 0 && (
          <div
            role="status"
            className="mt-4 rounded-[8px] border border-light-on-warning-container/25 bg-light-warning-container p-3.5 text-xs text-light-on-warning-container"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-title font-semibold">
                  {unansweredRequired.length} required parameter
                  {unansweredRequired.length > 1 ? 's are' : ' is'} still unanswered.
                </p>
                <p className="mt-0.5 font-body">
                  Tap any missing item below to jump straight to it, or submit as-is if intentional.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {unansweredRequired.slice(0, 12).map(({ item }) => {
                    const flatIdx = flatItems.findIndex((f) => f.item.id === item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSafeJump(flatIdx)}
                        className="inline-flex min-h-[36px] items-center rounded-[6px] border border-light-on-warning-container/30 bg-light-surface-container-lowest px-2.5 font-mono text-xs font-semibold text-light-on-warning-container hover:border-light-primary hover:text-light-primary"
                      >
                        {item.id}
                      </button>
                    );
                  })}
                  {unansweredRequired.length > 12 && (
                    <span className="inline-flex items-center px-2 font-mono text-xs">
                      +{unansweredRequired.length - 12} more
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Optional 10-Second Spoken Verification Clip (WCAG AAA Vermilion) */}
      <section className="rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Headphones className="h-4 w-4 text-light-primary" aria-hidden="true" />
            <h2 className="font-title text-sm font-semibold text-light-on-surface">
              10-Second Spoken Verification Clip
            </h2>
          </div>
          <span className="rounded-[6px] border border-light-outline bg-light-muted-surface px-2 py-0.5 font-mono text-[11px] font-medium text-light-on-muted-surface">
            OPTIONAL
          </span>
        </div>

        <p className="mt-1.5 font-body text-xs leading-relaxed text-light-on-surface-variant">
          {isTapOnly
            ? 'Since you completed this survey via tap, you may optionally record a brief 10-second spoken confirmation (e.g., your name & confirmation of ratings).'
            : 'Optionally attach a short 10-second spoken confirmation to accompany your checked PDF submission.'}
        </p>

        {isRecordingClip && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-[8px] border border-light-secondary bg-light-secondary-container px-3.5 py-2.5">
            <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-light-on-secondary-container">
              <span className="h-2.5 w-2.5 rounded-full bg-light-secondary" aria-hidden="true" />
              RECORDING AUDIO PROOF
            </span>
            <span className="font-mono-tabular text-sm font-semibold text-light-on-secondary-container">
              {formatCountdown(clipSecondsLeft)}
            </span>
          </div>
        )}

        <div className="mt-3.5 flex flex-wrap items-center gap-3">
          {!isRecordingClip ? (
            <button
              type="button"
              onClick={startVerificationClip}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[8px] border border-light-secondary bg-light-secondary-container px-4 font-label text-xs font-semibold text-light-on-secondary-container transition-colors hover:bg-light-on-secondary-container hover:text-light-on-secondary"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>
                {verificationClip ? 'Re-record 10s Clip' : 'Record 10s Verification Clip'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopVerificationClip}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[8px] border border-light-on-secondary-container bg-light-on-secondary-container px-4 font-label text-xs font-semibold text-light-on-secondary transition-opacity hover:opacity-95"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Stop Recording ({formatCountdown(clipSecondsLeft)})</span>
            </button>
          )}

          {verificationClip && !isRecordingClip && (
            <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-light-success/25 bg-light-success-container px-2.5 py-1 font-mono text-xs font-semibold text-light-on-success-container">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clip ready</span>
            </span>
          )}
        </div>
      </section>

      {/* Submission, Error Recovery & Local PDF/Audio Backup Export Card */}
      <section className="rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5 space-y-4">
        {submitResult ? (
          <div className="rounded-[8px] border border-light-success/30 bg-light-success-container p-4 text-light-on-success-container">
            <div className="flex items-center gap-2 font-headline text-base font-bold">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Survey Submitted Successfully</span>
            </div>
            <p className="mt-1 font-body text-xs">
              Thank you, {surveyPayload.profile.name || 'Expert'}. Your checked PDF report has been
              generated and packaged.
            </p>
            {(submitResult.pdfUrl || submitResult.folderUrl) && (
              <div className="mt-3 flex flex-wrap gap-3 font-label text-xs font-semibold">
                {submitResult.pdfUrl && (
                  <a
                    href={submitResult.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline"
                  >
                    <span>View PDF</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
                {submitResult.folderUrl && (
                  <a
                    href={submitResult.folderUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline"
                  >
                    <span>Open Folder</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-[8px] border border-light-primary bg-light-primary px-5 py-3 font-label text-base font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container disabled:cursor-not-allowed disabled:border-light-outline disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
          >
            {submitting ? (
              <>
                <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span>Generating PDF &amp; Submitting…</span>
              </>
            ) : (
              <>
                <Send className="h-5 w-5" aria-hidden="true" />
                <span>Submit Expert Survey</span>
              </>
            )}
          </button>
        )}

        {submitError && (
          <div
            role="alert"
            className="space-y-3 rounded-[8px] border border-light-on-error-container/25 bg-light-error-container p-4 text-xs text-light-on-error-container"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-title font-semibold">Submission Failed — Offline Recovery</p>
                <p className="mt-0.5 font-body">{submitError}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[8px] border border-light-primary bg-light-primary px-4 font-label text-xs font-semibold text-light-on-primary hover:bg-light-on-primary-container disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry Submit</span>
              </button>
            </div>
          </div>
        )}

        {/* Local PDF / Audio Backup Downloads */}
        <div className="flex flex-wrap gap-2.5 border-t border-light-outline pt-3.5">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-4 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
          >
            <FileText className="h-4 w-4 text-light-primary" aria-hidden="true" />
            <span>Download PDF Backup</span>
          </button>

          {(verificationClip || exportedAudio) && (
            <button
              type="button"
              onClick={handleDownloadAudio}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-4 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
            >
              <Download className="h-4 w-4 text-light-primary" aria-hidden="true" />
              <span>Download Audio Backup</span>
            </button>
          )}
        </div>
      </section>

      {/* Complete Answer Review Grouped by Section */}
      <div className="space-y-4">
        <h2 className="px-1 font-mono text-xs font-semibold uppercase tracking-wide text-light-on-surface-variant">
          Complete Response Review
        </h2>

        {questionsConfig.sections.map((section) => (
          <section
            key={section.id}
            className="overflow-hidden rounded-[12px] border border-light-outline bg-light-surface-container-lowest"
          >
            <header className="border-b border-light-outline bg-light-surface-container-low px-4 py-3">
              <h3 className="font-title text-sm font-semibold text-light-on-surface">
                Section {section.number} — {section.title}
              </h3>
            </header>

            <ul className="divide-y divide-light-outline">
              {section.items.map((item) => {
                const flatIdx = flatItems.findIndex((f) => f.item.id === item.id);
                const isComments = item.id === 'additional_comments';
                const ans = surveyPayload.responses[item.id];

                return (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-light-on-surface-variant">
                          {item.id}
                        </span>
                        <span className="font-body font-medium text-light-on-surface">
                          {item.text}
                        </span>
                      </div>

                      {isComments ? (
                        <p className="mt-1 font-body text-xs text-light-on-surface-variant">
                          {surveyPayload.additionalComments.trim() || 'No additional comments.'}
                        </p>
                      ) : ans ? (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded-[6px] border border-light-primary bg-light-primary-container px-2 py-0.5 font-mono text-xs font-semibold text-light-on-primary-container">
                            {ans.value} — {ans.label}
                          </span>
                          <span
                            className={`rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-medium ${
                              ans.mode === 'voice'
                                ? 'border-light-secondary bg-light-secondary-container text-light-on-secondary-container'
                                : 'border-light-outline bg-light-muted-surface text-light-on-muted-surface'
                            }`}
                          >
                            {ans.mode === 'voice' ? 'VOICE' : 'TAP'}
                          </span>
                          {ans.note && (
                            <span className="font-body italic text-light-on-surface-variant">
                              Note: {ans.note}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="mt-1.5 inline-block rounded-[6px] border border-light-on-warning-container/25 bg-light-warning-container px-2 py-0.5 font-mono text-xs font-medium text-light-on-warning-container">
                          UNANSWERED
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSafeJump(flatIdx)}
                      aria-label={`Edit ${item.id}`}
                      className="inline-flex min-h-[48px] sm:min-h-[40px] shrink-0 items-center gap-1 rounded-[6px] border border-light-outline bg-light-surface px-3 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:bg-light-primary-container hover:text-light-on-primary-container"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
