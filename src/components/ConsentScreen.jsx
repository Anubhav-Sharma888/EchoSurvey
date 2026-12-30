import React from 'react';
import {
  Mic,
  Hand,
  ShieldCheck,
  AlertTriangle,
  Volume2,
  CheckCircle2,
  Leaf,
  FileUp,
} from 'lucide-react';

export default function ConsentScreen({
  questionsConfig,
  isCustomConfig,
  speechSupported,
  researchConsent,
  audioConsent,
  onResearchConsentChange,
  onAudioConsentChange,
  onStartHandsFree,
  onStartManual,
  onOpenImportModal,
}) {
  const totalRequired = (questionsConfig?.sections || [])
    .flatMap((s) => s.items)
    .filter((i) => i.required).length;
  const thematicSectionCount = Math.max(
    (questionsConfig?.sections || []).filter((s) => s.id !== 'sec_comments').length,
    1
  );

  return (
    <div className="space-y-5">
      {/* Header card */}
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
            <Leaf className="h-3.5 w-3.5" />
            {isCustomConfig ? 'Imported Survey' : 'Fuzzy Delphi Method (FDM)'} · {totalRequired}{' '}
            Items
          </div>

          <button
            type="button"
            onClick={onOpenImportModal}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
          >
            <FileUp className="h-3.5 w-3.5" />
            Load PDF / Word
          </button>
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          {questionsConfig?.title || 'EchoSurvey Expert Questionnaire'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Evaluate {totalRequired} items across {thematicSectionCount} section
          {thematicSectionCount > 1 ? 's' : ''}. Switch seamlessly between{' '}
          <strong>Hands-Free Voice</strong> and <strong>Manual Tap</strong> at any point—tapping any
          answer immediately pauses voice.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          <div className="flex items-start gap-2">
            <Volume2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>Voice reads each item &amp; listens for 1–5, repeat, back, skip, or pause.</span>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>Auto-saved locally on your device so you never lose progress.</span>
          </div>
        </div>
      </div>

      {/* Browser compatibility notice */}
      {!speechSupported && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Browser Voice Recognition Unavailable</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-800">
              Your current browser does not expose the Web Speech Recognition API. For Hands-Free
              Voice mode, open this survey in <strong>Google Chrome</strong>,{' '}
              <strong>Microsoft Edge</strong>, or <strong>Safari</strong>. You can still complete
              the entire survey right now in <strong>Manual Tap</strong> mode.
            </p>
          </div>
        </div>
      )}

      {/* Consent card */}
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-5">
        <h2 className="text-base font-semibold text-slate-900">Informed Consent</h2>

        {/* Required research consent */}
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 transition hover:border-emerald-300 has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50/50">
          <input
            type="checkbox"
            checked={researchConsent}
            onChange={(e) => onResearchConsentChange(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 accent-emerald-600"
          />
          <div className="text-sm">
            <span className="font-semibold text-slate-900">
              Research Participation Consent <span className="text-rose-600">*</span>
            </span>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              I agree to participate in this academic Fuzzy Delphi Method (FDM) expert survey on EV
              environmental sustainability. My ratings and expert profile will be used solely for
              research aggregation and validation.
            </p>
          </div>
        </label>

        {/* Optional audio recording toggle */}
        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4">
          <div className="text-sm">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-900">Audio Proof Recording</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                Optional
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Record a lightweight audio clip during spoken responses as verification proof for the
              submitted PDF report. You can still use voice or tap without audio recording.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={audioConsent}
            aria-label="Toggle optional audio recording consent"
            onClick={() => onAudioConsentChange(!audioConsent)}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 ${
              audioConsent ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                audioConsent ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Action buttons */}
        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <button
            type="button"
            disabled={!researchConsent || !speechSupported}
            onClick={onStartHandsFree}
            className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            <Mic className="h-5 w-5" />
            Start Hands-Free
          </button>

          <button
            type="button"
            disabled={!researchConsent}
            onClick={onStartManual}
            className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl border-2 border-slate-900 bg-white px-4 py-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-50 active:scale-[0.99] disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
          >
            <Hand className="h-5 w-5" />
            Start Manual Tap
          </button>
        </div>

        {!researchConsent && (
          <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Please check the research consent box above to begin.
          </p>
        )}
      </div>
    </div>
  );
}
