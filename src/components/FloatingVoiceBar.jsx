import React from 'react';
import { Mic, Pause, RotateCcw, SkipBack } from 'lucide-react';
import { VOICE_STATES } from '../engine/voiceController.js';

/**
 * Tactile Swiss Bottom Hardware Voice Dock
 * - Fits cleanly within 390px with >=48px touch targets and safe-area-inset-bottom.
 * - WCAG AAA contrast: active Pause button uses #9A200E (light-on-secondary-container)
 *   with #FFFFFF text (never white text on #D9381E).
 */
export default function FloatingVoiceBar({
  voiceState,
  voiceLang = 'en-US',
  speechSupported,
  canGoBack,
  onCycleLang,
  onResumeVoice,
  onPauseVoice,
  onRepeat,
  onBack,
}) {
  const isActive =
    voiceState === VOICE_STATES.SPEAKING_QUESTION ||
    voiceState === VOICE_STATES.LISTENING ||
    voiceState === VOICE_STATES.VALIDATING ||
    voiceState === VOICE_STATES.CLARIFYING;

  const isListening = voiceState === VOICE_STATES.LISTENING;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 border-t border-light-outline bg-light-surface-container-lowest"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto flex max-w-xl items-center gap-1.5 px-2.5 pt-2.5">
        {/* Back button */}
        <button
          type="button"
          disabled={!canGoBack}
          onClick={onBack}
          aria-label="Go to previous item"
          className="flex min-h-[48px] min-w-[48px] shrink-0 flex-col items-center justify-center rounded-[8px] border border-light-outline bg-light-surface px-2 text-light-on-surface transition-colors hover:border-light-outline-strong disabled:cursor-not-allowed disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
        >
          <SkipBack className="h-4 w-4" aria-hidden="true" />
          <span className="mt-0.5 font-mono text-[10px] font-medium">Back</span>
        </button>

        {/* Repeat button */}
        <button
          type="button"
          disabled={!speechSupported}
          onClick={onRepeat}
          aria-label="Repeat current question"
          className="flex min-h-[48px] min-w-[48px] shrink-0 flex-col items-center justify-center rounded-[8px] border border-light-outline bg-light-surface px-2 text-light-on-surface transition-colors hover:border-light-outline-strong disabled:cursor-not-allowed disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span className="mt-0.5 font-mono text-[10px] font-medium">Repeat</span>
        </button>

        {/* Center Voice Action Control */}
        {isActive ? (
          <button
            type="button"
            onClick={onPauseVoice}
            className="relative flex min-h-[48px] min-w-0 flex-1 items-center justify-center gap-2 rounded-[8px] border border-light-on-secondary-container bg-light-on-secondary-container px-3 font-label text-sm font-semibold text-light-on-secondary transition-colors hover:opacity-95 active:scale-[0.99]"
          >
            {isListening && (
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-light-secondary-container opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-light-secondary-container" />
              </span>
            )}
            <Pause className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Pause Voice</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!speechSupported}
            onClick={onResumeVoice}
            className="flex min-h-[48px] min-w-0 flex-1 items-center justify-center gap-2 rounded-[8px] border border-light-primary bg-light-primary px-3 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container active:scale-[0.99] disabled:cursor-not-allowed disabled:border-light-outline disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
          >
            <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {voiceState === VOICE_STATES.PAUSED ? 'Resume Voice' : 'Hands-Free'}
            </span>
          </button>
        )}

        {/* Accent / Language quick-toggle */}
        {speechSupported && onCycleLang && (
          <button
            type="button"
            onClick={onCycleLang}
            aria-label={`Switch speech recognition accent (currently ${voiceLang})`}
            title="Switch voice accent (US / IN / GB)"
            className="flex min-h-[48px] min-w-[48px] shrink-0 flex-col items-center justify-center rounded-[8px] border border-light-outline bg-light-surface px-1.5 text-light-on-surface transition-colors hover:border-light-outline-strong"
          >
            <span className="font-mono text-[11px] font-semibold uppercase leading-none">
              {voiceLang.split('-')[1] || 'US'}
            </span>
            <span className="mt-1 font-mono text-[9px] font-medium text-light-on-surface-variant">
              Accent
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
