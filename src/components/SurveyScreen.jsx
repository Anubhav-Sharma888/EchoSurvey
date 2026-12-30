import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Mic,
  Hand,
  Volume2,
  Loader2,
  PauseCircle,
  HelpCircle,
  MessageSquarePlus,
  ClipboardCheck,
} from 'lucide-react';
import { VOICE_STATES } from '../engine/voiceController.js';

function getVoiceBadge(voiceState) {
  switch (voiceState) {
    case VOICE_STATES.SPEAKING_QUESTION:
      return {
        label: 'Speaking Question',
        classes: 'bg-sky-50 text-sky-700 ring-sky-200',
        icon: Volume2,
      };
    case VOICE_STATES.LISTENING:
      return {
        label: 'Listening…',
        classes: 'bg-emerald-50 text-emerald-700 ring-emerald-300',
        icon: Mic,
      };
    case VOICE_STATES.VALIDATING:
      return {
        label: 'Validating…',
        classes: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
        icon: Loader2,
        spin: true,
      };
    case VOICE_STATES.CLARIFYING:
      return {
        label: 'Clarifying…',
        classes: 'bg-amber-50 text-amber-800 ring-amber-300',
        icon: HelpCircle,
      };
    case VOICE_STATES.PAUSED:
      return {
        label: 'Voice Paused',
        classes: 'bg-slate-100 text-slate-700 ring-slate-300',
        icon: PauseCircle,
      };
    default:
      return {
        label: 'Manual Tap Mode',
        classes: 'bg-slate-100 text-slate-700 ring-slate-200',
        icon: Hand,
      };
  }
}

export default function SurveyScreen({
  questionsConfig,
  flatItems,
  currentIndex,
  responses,
  additionalComments,
  voiceState,
  transcript,
  voiceNotice,
  speechSupported,
  onListenNow,
  onInterruptToManual,
  onSelectAnswer,
  onUpdateNote,
  onUpdateComments,
  onPrev,
  onNext,
  onJumpToIndex,
  onGoToReview,
}) {
  const [showNoteInput, setShowNoteInput] = useState(false);

  const entry = flatItems[currentIndex];
  if (!entry) return null;

  const { item, section } = entry;
  const currentResponse = responses[item.id];
  const isCommentsItem = item.id === 'additional_comments';

  const requiredItems = flatItems.filter((f) => f.item.required);
  const answeredRequiredCount = requiredItems.filter((f) => Boolean(responses[f.item.id])).length;
  const overallPercent = Math.round((answeredRequiredCount / Math.max(requiredItems.length, 1)) * 100);

  const sectionItems = section.items || [];
  const sectionAnswered = sectionItems.filter((i) =>
    i.id === 'additional_comments' ? Boolean(additionalComments.trim()) : Boolean(responses[i.id])
  ).length;
  const sectionPercent = Math.round((sectionAnswered / Math.max(sectionItems.length, 1)) * 100);

  const badge = getVoiceBadge(voiceState);
  const BadgeIcon = badge.icon;

  const likertScale = questionsConfig?.scales?.likert_5 || [];
  const yesNoScale = questionsConfig?.scales?.yes_no || [];

  const handleManualOptionTap = (value, label) => {
    // Instant Tap Interrupt MUST fire immediately on any answer button tap
    onInterruptToManual();
    onSelectAnswer(item, value, label, 'manual');
  };

  const isFirst = currentIndex === 0;
  const isLast = currentIndex === flatItems.length - 1;

  return (
    <div className="space-y-4 pb-28">
      {/* Section & Overall Progress Card */}
      <div className="rounded-2xl bg-white p-4 shadow-[0_2px_10px_rgba(11,18,21,0.03)] ring-1 ring-[#E6E9E4]">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#526067]">
          <span>
            Section {section.number} of {questionsConfig.sections.length}:{' '}
            <strong className="text-[#0B1215]">{section.title}</strong>
          </span>
          <span className="tabular-nums font-bold text-emerald-700">
            {answeredRequiredCount}/{requiredItems.length} rated
          </span>
        </div>

        {/* Overall progress bar */}
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#F3F5F4]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300"
            style={{ width: `${overallPercent}%` }}
          />
        </div>

        {/* Section pills */}
        <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {questionsConfig.sections.map((sec) => {
            const firstIdx = flatItems.findIndex((f) => f.section.id === sec.id);
            const isCurrentSec = sec.id === section.id;
            const secDone = sec.items.every((i) =>
              i.id === 'additional_comments'
                ? Boolean(additionalComments.trim())
                : Boolean(responses[i.id])
            );

            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => {
                  onInterruptToManual();
                  if (firstIdx >= 0) onJumpToIndex(firstIdx);
                }}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  isCurrentSec
                    ? 'bg-[#0B1215] text-white'
                    : secDone
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : 'bg-[#F3F5F4] text-[#526067] hover:bg-slate-200/80'
                }`}
              >
                S{sec.number}
              </button>
            );
          })}
        </div>
      </div>

      {/* Dark Acoustic Voice Stage (Matches Figma Screen 02) */}
      <div className="rounded-2xl bg-[#0F172A] px-4 py-3.5 text-white shadow-[0_6px_20px_rgba(15,23,42,0.16)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {voiceState === VOICE_STATES.LISTENING && (
              <div className="flex h-4 items-end gap-[3px]" aria-hidden="true">
                <span className="eq-bar h-3.5 w-[3px] rounded-full bg-emerald-400" />
                <span className="eq-bar h-4 w-[3px] rounded-full bg-emerald-300" />
                <span className="eq-bar h-3 w-[3px] rounded-full bg-emerald-400" />
                <span className="eq-bar h-4 w-[3px] rounded-full bg-emerald-300" />
                <span className="eq-bar h-2.5 w-[3px] rounded-full bg-emerald-400" />
              </div>
            )}
            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide ${
                voiceState === VOICE_STATES.LISTENING
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30'
                  : voiceState === VOICE_STATES.VALIDATING
                    ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30'
                    : voiceState === VOICE_STATES.CLARIFYING
                      ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/30'
                      : 'bg-white/10 text-slate-200 ring-1 ring-white/15'
              }`}
            >
              <BadgeIcon className={`h-3.5 w-3.5 ${badge.spin ? 'animate-spin' : ''}`} />
              <span>{badge.label}</span>
            </div>
          </div>

          {speechSupported && voiceState !== VOICE_STATES.LISTENING && onListenNow && (
            <button
              type="button"
              onClick={onListenNow}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-emerald-500 px-3 text-[11px] font-bold text-[#0B1215] transition hover:bg-emerald-400 active:scale-95"
            >
              <Mic className="h-3.5 w-3.5" />
              Tap &amp; Speak
            </button>
          )}
        </div>

        <p className="mt-2 truncate text-xs text-slate-300">
          {transcript?.interim || transcript?.final ? (
            <span className="font-medium italic text-emerald-300">
              “{transcript.interim || transcript.final}”
            </span>
          ) : voiceNotice?.message ? (
            <span
              className={
                voiceNotice.type === 'error'
                  ? 'font-semibold text-rose-300'
                  : voiceNotice.type === 'warning'
                    ? 'font-medium text-amber-300'
                    : 'text-slate-200'
              }
            >
              {voiceNotice.message}
            </span>
          ) : (
            <span className="text-slate-400">
              Wait for the beep and speak 1–5, or tap any option below.
            </span>
          )}
        </p>
      </div>

      {/* Elevated Question Card */}
      <div className="rounded-3xl bg-white p-5 shadow-[0_4px_20px_rgba(11,18,21,0.05)] ring-1 ring-[#E6E9E4] sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold tracking-wide text-slate-700">
            {item.id}
            <span className="font-normal text-slate-400">·</span>
            Item {item.number} of {flatItems.length}
          </span>

          {currentResponse && !isCommentsItem && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                currentResponse.mode === 'voice'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {currentResponse.mode === 'voice' ? (
                <Mic className="h-3 w-3" />
              ) : (
                <Hand className="h-3 w-3" />
              )}
              {currentResponse.mode === 'voice' ? 'Voice' : 'Tap'}
            </span>
          )}
        </div>

        <h2 className="mt-4 text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
          {item.text}
        </h2>
        <p className="mt-1.5 text-xs text-slate-500">
          {section.description} ({sectionAnswered}/{sectionItems.length} in this section ·{' '}
          {sectionPercent}%)
        </p>

        {/* Answer Input Area by Type */}
        <div className="mt-6">
          {item.type === 'likert_5' && (
            <div className="space-y-2.5" role="radiogroup" aria-label={`Rate ${item.text} from 1 to 5`}>
              {likertScale.map((opt) => {
                const isSelected = currentResponse?.value === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleManualOptionTap(opt.value, opt.label)}
                    className={`flex min-h-[54px] w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition active:scale-[0.99] ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-base font-bold tabular-nums ${
                          isSelected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {opt.value}
                      </span>
                      <span className="text-sm font-semibold sm:text-base">{opt.label}</span>
                    </div>
                    {isSelected && (
                      <span className="text-xs font-semibold text-emerald-700">Selected</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {item.type === 'yes_no' && (
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={item.text}>
              {yesNoScale.map((opt) => {
                const isSelected = currentResponse?.value === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleManualOptionTap(opt.value, opt.label)}
                    className={`flex min-h-[56px] items-center justify-center rounded-xl border-2 px-4 py-3 text-base font-semibold transition active:scale-[0.99] ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {item.type === 'short_text' && (
            <div>
              <textarea
                rows={4}
                value={isCommentsItem ? additionalComments : currentResponse?.value || ''}
                placeholder={item.placeholder || 'Type your response here...'}
                onFocus={() => onInterruptToManual()}
                onChange={(e) => {
                  onInterruptToManual();
                  if (isCommentsItem) {
                    onUpdateComments(e.target.value);
                  } else {
                    onSelectAnswer(item, e.target.value, e.target.value, 'manual', {
                      autoAdvance: false,
                    });
                  }
                }}
                className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                Optional. Focusing this box automatically switches to manual mode.
              </p>
            </div>
          )}
        </div>

        {/* Optional per-item note box (for non-short_text items) */}
        {!isCommentsItem && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            {!showNoteInput && !currentResponse?.note ? (
              <button
                type="button"
                onClick={() => {
                  onInterruptToManual();
                  setShowNoteInput(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-700"
              >
                <MessageSquarePlus className="h-4 w-4" />
                Add optional note for {item.id}
              </button>
            ) : (
              <div>
                <label
                  htmlFor={`note-${item.id}`}
                  className="mb-1.5 block text-xs font-semibold text-slate-600"
                >
                  Optional Note ({item.id})
                </label>
                <input
                  id={`note-${item.id}`}
                  type="text"
                  value={currentResponse?.note || ''}
                  placeholder="Add rationale, caveat, or regional context..."
                  onFocus={() => onInterruptToManual()}
                  onChange={(e) => onUpdateNote(item.id, e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Item Navigation Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={isFirst}
          onClick={() => {
            onInterruptToManual();
            onPrev();
          }}
          className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
          Prev
        </button>

        <button
          type="button"
          onClick={() => {
            onInterruptToManual();
            onGoToReview();
          }}
          className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
        >
          <ClipboardCheck className="h-4 w-4" />
          Review ({answeredRequiredCount}/{requiredItems.length})
        </button>

        {!isLast ? (
          <button
            type="button"
            onClick={() => {
              onInterruptToManual();
              onNext();
            }}
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onInterruptToManual();
              onGoToReview();
            }}
            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Finish
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
