import React from 'react';
import {
  Mic,
  Hand,
  ShieldCheck,
  AlertTriangle,
  Volume2,
  CheckCircle2,
  FileUp,
  AudioLines,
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
    <div className="space-y-4">
      {/* Header / Survey Briefing Card (Tactile Swiss) */}
      <section className="rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-[6px] border border-light-primary bg-light-primary-container px-2.5 py-1 font-mono text-xs font-medium text-light-on-primary-container">
            <AudioLines className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isCustomConfig ? 'IMPORTED SURVEY' : 'FUZZY DELPHI (FDM)'} · {totalRequired} ITEMS
            </span>
          </div>

          {onOpenImportModal && (
            <button
              type="button"
              onClick={onOpenImportModal}
              className="inline-flex min-h-[48px] sm:min-h-[38px] items-center gap-1.5 rounded-[6px] border border-light-outline bg-light-surface-container-lowest px-3 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Load PDF / Word</span>
            </button>
          )}
        </div>

        <h1 className="mt-4 font-headline text-2xl font-bold leading-[30px] text-light-on-surface">
          {questionsConfig?.title || 'EchoSurvey Expert Questionnaire'}
        </h1>
        <p className="mt-2 font-body text-sm leading-5 text-light-on-surface-variant">
          Evaluate <span className="font-mono-tabular font-semibold text-light-on-surface">{totalRequired}</span>{' '}
          items across{' '}
          <span className="font-mono-tabular font-semibold text-light-on-surface">
            {thematicSectionCount}
          </span>{' '}
          section{thematicSectionCount > 1 ? 's' : ''}. Switch seamlessly between{' '}
          <strong className="text-light-on-surface">Hands-Free Voice</strong> and{' '}
          <strong className="text-light-on-surface">Manual Tap</strong> at any point—tapping any
          option immediately pauses voice.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-[8px] border border-light-outline bg-light-surface p-3.5 text-xs text-light-on-surface-variant">
          <div className="flex items-start gap-2">
            <Volume2 className="mt-0.5 h-4 w-4 shrink-0 text-light-primary" aria-hidden="true" />
            <span>
              Voice introduces the scale once, beeps before listening, and confirms each selected
              label aloud.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-light-primary" aria-hidden="true" />
            <span>Auto-saved locally on your device so you never lose progress mid-session.</span>
          </div>
        </div>
      </section>

      {/* Browser compatibility notice */}
      {!speechSupported && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[12px] border border-light-on-warning-container/25 bg-light-warning-container p-4 text-sm text-light-on-warning-container"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-title text-sm font-semibold">Voice Input Unavailable</p>
            <p className="mt-1 font-body text-xs leading-relaxed">
              Your current browser does not expose microphone recording or Web Speech Recognition.
              Open this survey in <strong>Chrome</strong>, <strong>Edge</strong>, or{' '}
              <strong>Safari</strong> for Hands-Free Voice, or continue right now in{' '}
              <strong>Manual Tap</strong> mode.
            </p>
          </div>
        </div>
      )}

      {/* Informed Consent Card */}
      <section className="rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-lg font-bold text-light-on-surface">Informed Consent</h2>
          <span className="font-mono text-xs font-medium text-light-on-surface-variant">
            STEP 1 / 3
          </span>
        </div>

        {/* Required research consent */}
        <label className="flex cursor-pointer items-start gap-3 rounded-[8px] border border-light-outline bg-light-surface p-4 transition-colors hover:border-light-primary has-[:checked]:border-light-primary has-[:checked]:bg-light-primary-container">
          <input
            type="checkbox"
            checked={researchConsent}
            onChange={(e) => onResearchConsentChange(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 rounded-[4px] border-light-outline-strong accent-light-primary"
          />
          <div className="text-sm">
            <span className="font-title font-semibold text-light-on-surface">
              Research Participation Consent{' '}
              <span className="text-light-on-secondary-container" aria-hidden="true">
                *
              </span>
            </span>
            <p className="mt-1 font-body text-xs leading-relaxed text-light-on-surface-variant">
              I agree to participate in this expert survey. My ratings and profile metadata will be
              used solely for research aggregation and verification.
            </p>
          </div>
        </label>

        {/* Optional audio recording toggle */}
        <div className="flex items-start justify-between gap-4 rounded-[8px] border border-light-outline bg-light-surface-container-lowest p-4">
          <div className="text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-title font-semibold text-light-on-surface">
                Audio Proof Recording
              </span>
              <span className="rounded-[6px] border border-light-outline bg-light-muted-surface px-2 py-0.5 font-mono text-[11px] font-medium text-light-on-muted-surface">
                OPTIONAL
              </span>
            </div>
            <p className="mt-1 font-body text-xs leading-relaxed text-light-on-surface-variant">
              Attach a spoken audio verification clip with your checked PDF report. You can still
              use Hands-Free Voice or Manual Tap without enabling this.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={audioConsent}
            aria-label="Toggle optional audio recording consent"
            onClick={() => onAudioConsentChange(!audioConsent)}
            className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
              audioConsent
                ? 'border-light-primary bg-light-primary'
                : 'border-light-outline-strong bg-light-surface-container'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-light-surface-container-lowest shadow-xs transition-transform ${
                audioConsent ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Mode launch buttons (>=48px touch targets) */}
        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <button
            type="button"
            disabled={!researchConsent || !speechSupported}
            onClick={onStartHandsFree}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[8px] border border-light-primary bg-light-primary px-4 py-3 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container disabled:cursor-not-allowed disabled:border-light-outline disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
          >
            <Mic className="h-5 w-5" aria-hidden="true" />
            <span>Start Hands-Free</span>
          </button>

          <button
            type="button"
            disabled={!researchConsent}
            onClick={onStartManual}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-4 py-3 font-label text-sm font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary disabled:cursor-not-allowed disabled:border-light-outline disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
          >
            <Hand className="h-5 w-5" aria-hidden="true" />
            <span>Start Manual Tap</span>
          </button>
        </div>

        {!researchConsent && (
          <p className="flex items-center justify-center gap-1.5 font-body text-xs text-light-on-surface-variant">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Please check the research consent box above to begin.</span>
          </p>
        )}
      </section>
    </div>
  );
}
