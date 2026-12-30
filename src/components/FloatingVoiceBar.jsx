import React from 'react';
import { Mic, Pause, RotateCcw, SkipBack } from 'lucide-react';
import { VOICE_STATES } from '../engine/voiceController.js';

export default function FloatingVoiceBar({
  voiceState,
  voiceLang = 'en-IN',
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
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto flex max-w-xl items-center gap-2 px-4 pt-3">
        {/* Back button */}
        <button
          type="button"
          disabled={!canGoBack}
          onClick={onBack}
          aria-label="Go to previous item"
          className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-40"
        >
          <SkipBack className="h-4 w-4" />
          <span className="mt-0.5 text-[10px] font-semibold">Back</span>
        </button>

        {/* Repeat button */}
        <button
          type="button"
          disabled={!speechSupported}
          onClick={onRepeat}
          aria-label="Repeat current question"
          className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4" />
          <span className="mt-0.5 text-[10px] font-semibold">Repeat</span>
        </button>

        {/* Primary Start / Resume Voice OR Pause button */}
        {isActive ? (
          <button
            type="button"
            onClick={onPauseVoice}
            className="relative flex min-h-[48px] flex-1 items-center justify-center gap-2.5 rounded-xl bg-amber-500 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-amber-600 active:scale-[0.99]"
          >
            {isListening && (
              <span className="relative flex h-3 w-3">
                <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
              </span>
            )}
            <Pause className="h-4 w-4" />
            <span>Pause Voice</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!speechSupported}
            onClick={onResumeVoice}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            <Mic className="h-4 w-4" />
            <span>{voiceState === VOICE_STATES.PAUSED ? 'Resume Voice' : 'Hands-Free Voice'}</span>
          </button>
        )}
        {/* Accent / Language quick-toggle for better speech accuracy */}
        {speechSupported && onCycleLang && (
          <button
            type="button"
            onClick={onCycleLang}
            aria-label={`Switch speech recognition accent (currently ${voiceLang})`}
            title="Switch voice accent (EN-IN / EN-US / EN-GB)"
            className="flex min-h-[48px] min-w-[48px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-slate-700 transition hover:bg-slate-100 active:scale-95"
          >
            <span className="text-[11px] font-bold uppercase tracking-tight">
              {voiceLang.split('-')[1] || 'EN'}
            </span>
            <span className="mt-0.5 text-[9px] font-semibold text-slate-500">Accent</span>
          </button>
        )}
      </div>
    </div>
  );
}
