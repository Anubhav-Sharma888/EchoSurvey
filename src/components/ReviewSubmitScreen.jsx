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
} from 'lucide-react';
import { AudioProofRecorder } from '../engine/audioRecorder.js';
import { generateCheckedPdf } from '../engine/pdfGenerator.js';
import { submitSurveyBundle, downloadBlobLocally } from '../services/submitter.js';
import { submitResponseToSupabase } from '../services/supabaseClient.js';

const VERIFICATION_SECONDS = 10;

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
  const isTapOnly = surveyPayload.modeSummary.voiceCount === 0;

  useEffect(() => {
    return () => {
      if (clipTimerRef.current) clearInterval(clipTimerRef.current);
    };
  }, []);

  const stopVerificationClip = async () => {
    if (clipTimerRef.current) {
      clearInterval(clipTimerRef.current);
      clipTimerRef.current = null;
    }
    setIsRecordingClip(false);
    if (clipRecorderRef.current) {
      const result = await clipRecorderRef.current.stopAndExport();
      clipRecorderRef.current = null;
      setVerificationClip(result);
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

  const handleSubmit = async () => {
    setSubmitting(true);
    setSubmitError('');

    try {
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
    }
  };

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

  const handleDownloadAudio = () => {
    const audio = verificationClip || exportedAudio;
    if (!audio?.blob) return;
    const ext = audio.mimeType?.includes('mp4') ? 'm4a' : 'webm';
    const dateStr = surveyPayload.profile.date || new Date().toISOString().slice(0, 10);
    downloadBlobLocally(audio.blob, `ev_fdm_audio_proof_${dateStr}.${ext}`);
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header & Summary Card */}
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold text-slate-900">Review &amp; Submit</h1>
          <button
            type="button"
            onClick={onBackToSurvey}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Survey
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-lg font-bold tabular-nums text-slate-900">
              {requiredItems.length - unansweredRequired.length}/{requiredItems.length}
            </div>
            <div className="text-[11px] font-medium text-slate-500">Rated</div>
          </div>
          <div className="rounded-xl bg-emerald-50 p-3">
            <div className="text-lg font-bold tabular-nums text-emerald-700">
              {surveyPayload.modeSummary.voiceCount}
            </div>
            <div className="text-[11px] font-medium text-emerald-700">Via Voice</div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-lg font-bold tabular-nums text-slate-900">
              {surveyPayload.modeSummary.manualCount}
            </div>
            <div className="text-[11px] font-medium text-slate-500">Via Tap</div>
          </div>
        </div>

        {unansweredRequired.length > 0 && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-amber-50 p-3.5 text-xs text-amber-900 ring-1 ring-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <span className="font-semibold">
                {unansweredRequired.length} required parameter
                {unansweredRequired.length > 1 ? 's are' : ' is'} still unanswered.
              </span>{' '}
              Tap any unanswered row below to jump straight to it, or submit as-is if intentional.
            </div>
          </div>
        )}
      </div>

      {/* Optional 10-second spoken verification clip (especially highlighted for tap-only users) */}
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Headphones className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">
                10-Second Spoken Verification Clip
              </h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                Optional
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {isTapOnly
                ? 'Since you completed this survey via tap, you may optionally record a brief 10-second spoken confirmation (e.g., your name & confirmation of ratings).'
                : 'Optionally attach a short 10-second spoken confirmation to accompany your PDF submission.'}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          {!isRecordingClip ? (
            <button
              type="button"
              onClick={startVerificationClip}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
            >
              <Mic className="h-4 w-4" />
              {verificationClip ? 'Re-record 10s Clip' : 'Record 10s Verification Clip'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopVerificationClip}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop Recording ({clipSecondsLeft}s left)
            </button>
          )}

          {verificationClip && !isRecordingClip && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Verification clip ready
            </span>
          )}
        </div>
      </div>

      {/* Submission Result / Error / Actions */}
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 space-y-4">
        {submitResult ? (
          <div className="rounded-xl bg-emerald-50 p-4 text-emerald-900 ring-1 ring-emerald-200">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Survey Submitted Successfully
            </div>
            <p className="mt-1 text-xs text-emerald-800">
              Thank you, {surveyPayload.profile.name || 'Expert'}. Your checked PDF report has been
              generated and packaged.
            </p>
            {(submitResult.pdfUrl || submitResult.folderUrl) && (
              <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold">
                {submitResult.pdfUrl && (
                  <a
                    href={submitResult.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-700 underline"
                  >
                    View PDF <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {submitResult.folderUrl && (
                  <a
                    href={submitResult.folderUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-700 underline"
                  >
                    Open Folder <ExternalLink className="h-3 w-3" />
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
            className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-5 py-3 text-base font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <RefreshCw className="h-5 w-5 animate-spin" />
                Generating PDF &amp; Submitting…
              </>
            ) : (
              <>
                <Send className="h-5 w-5" />
                Submit Expert Survey
              </>
            )}
          </button>
        )}

        {submitError && (
          <div
            role="alert"
            className="space-y-3 rounded-xl bg-rose-50 p-4 text-xs text-rose-900 ring-1 ring-rose-200"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <p className="font-bold">Submission Failed</p>
                <p className="mt-0.5 text-rose-800">{submitError}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSubmit}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 font-semibold text-white hover:bg-rose-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Submit
              </button>
            </div>
          </div>
        )}

        {/* Local PDF / Audio Backup Downloads (always available after generation or on demand) */}
        <div className="flex flex-wrap gap-2.5 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 text-emerald-600" />
            Download PDF Backup
          </button>

          {(verificationClip || exportedAudio) && (
            <button
              type="button"
              onClick={handleDownloadAudio}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-4 w-4 text-emerald-600" />
              Download Audio Backup
            </button>
          )}
        </div>
      </div>

      {/* Complete Answer Review Grouped by Section */}
      <div className="space-y-4">
        <h2 className="px-1 text-sm font-bold uppercase tracking-wider text-slate-500">
          Complete Response Review
        </h2>

        {questionsConfig.sections.map((section) => (
          <div
            key={section.id}
            className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200"
          >
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">
                Section {section.number} — {section.title}
              </h3>
            </div>

            <ul className="divide-y divide-slate-100">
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
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-500">{item.id}</span>
                        <span className="font-medium text-slate-900">{item.text}</span>
                      </div>

                      {isComments ? (
                        <p className="mt-1 text-xs text-slate-600">
                          {surveyPayload.additionalComments.trim() || 'No additional comments.'}
                        </p>
                      ) : ans ? (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-emerald-800">
                            {ans.value} — {ans.label}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {ans.mode}
                          </span>
                          {ans.note && (
                            <span className="italic text-slate-500">Note: {ans.note}</span>
                          )}
                        </div>
                      ) : (
                        <span className="mt-1 inline-block rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                          Unanswered
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onJumpToItem(flatIdx)}
                      aria-label={`Edit ${item.id}`}
                      className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
