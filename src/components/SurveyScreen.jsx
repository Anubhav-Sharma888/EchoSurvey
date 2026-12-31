import React, { useRef, useState } from 'react';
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
  LayoutGrid,
  Check,
} from 'lucide-react';
import { VOICE_STATES } from '../engine/voiceController.js';
import QuestionJumpDrawer from './QuestionJumpDrawer.jsx';

/**
 * Strict 1:1 mapping from VoiceController's real states to Tactile Swiss tokens.
 * Never renders conflicting badges simultaneously.
 * Vermilion text always uses #9A200E (light-on-secondary-container) on #FFEDE9 (light-secondary-container).
 */
function getVoiceTelemetry(voiceState) {
  switch (voiceState) {
    case VOICE_STATES.SPEAKING_QUESTION:
      return {
        label: 'SPEAKING',
        stageClasses: 'border-light-primary bg-light-primary-container',
        badgeClasses:
          'border-light-primary bg-light-surface-container-lowest text-light-on-primary-container',
        textClasses: 'text-light-on-primary-container',
        icon: Volume2,
        isListening: false,
        spin: false,
      };
    case VOICE_STATES.LISTENING:
      return {
        label: 'LISTENING',
        stageClasses: 'border-light-secondary bg-light-secondary-container',
        badgeClasses:
          'border-light-secondary bg-light-surface-container-lowest text-light-on-secondary-container',
        textClasses: 'text-light-on-secondary-container',
        icon: Mic,
        isListening: true,
        spin: false,
      };
    case VOICE_STATES.VALIDATING:
      return {
        label: 'TRANSCRIBING',
        stageClasses: 'border-light-primary bg-light-primary-container',
        badgeClasses:
          'border-light-primary bg-light-surface-container-lowest text-light-on-primary-container',
        textClasses: 'text-light-on-primary-container',
        icon: Loader2,
        isListening: false,
        spin: true,
      };
    case VOICE_STATES.CLARIFYING:
      return {
        label: 'CLARIFYING',
        stageClasses: 'border-light-on-warning-container/30 bg-light-warning-container',
        badgeClasses:
          'border-light-on-warning-container/30 bg-light-surface-container-lowest text-light-on-warning-container',
        textClasses: 'text-light-on-warning-container',
        icon: HelpCircle,
        isListening: false,
        spin: false,
      };
    case VOICE_STATES.PAUSED:
      return {
        label: 'VOICE PAUSED',
        stageClasses: 'border-light-outline-strong bg-light-surface-container-low',
        badgeClasses:
          'border-light-outline-strong bg-light-surface-container-lowest text-light-on-surface',
        textClasses: 'text-light-on-surface-variant',
        icon: PauseCircle,
        isListening: false,
        spin: false,
      };
    default:
      return {
        label: 'MANUAL TAP',
        stageClasses: 'border-light-outline bg-light-surface-container-lowest',
        badgeClasses: 'border-light-outline bg-light-muted-surface text-light-on-muted-surface',
        textClasses: 'text-light-on-surface-variant',
        icon: Hand,
        isListening: false,
        spin: false,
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
  const [jumpDrawerOpen, setJumpDrawerOpen] = useState(false);
  const jumpTriggerRef = useRef(null);

  const entry = flatItems[currentIndex];
  if (!entry) return null;

  const { item, section } = entry;
  const currentResponse = responses[item.id];
  const isCommentsItem = item.id === 'additional_comments';

  const requiredItems = flatItems.filter((f) => f.item.required);
  const answeredRequiredCount = requiredItems.filter((f) => Boolean(responses[f.item.id])).length;
  const overallPercent = Math.round(
    (answeredRequiredCount / Math.max(requiredItems.length, 1)) * 100
  );

  const sectionItems = section.items || [];
  const sectionAnswered = sectionItems.filter((i) =>
    i.id === 'additional_comments' ? Boolean(additionalComments.trim()) : Boolean(responses[i.id])
  ).length;

  const telemetry = getVoiceTelemetry(voiceState);
  const BadgeIcon = telemetry.icon;

  const likertScale = questionsConfig?.scales?.likert_5 || [];
  const yesNoScale = questionsConfig?.scales?.yes_no || [];

  const handleManualOptionTap = (value, label) => {
    // Instant Tap Interrupt MUST fire immediately on any answer button tap
    onInterruptToManual();
    onSelectAnswer(item, value, label, 'manual');
  };

  const handleOpenJumpDrawer = () => {
    // Voice-safety guard: immediately interrupt voice BEFORE opening the drawer
    onInterruptToManual();
    setJumpDrawerOpen(true);
  };

  const isFirst = currentIndex === 0;
  const isLast = currentIndex === flatItems.length - 1;

  return (
    <div className="space-y-4 pb-32">
      {/* Section & Progress Telemetry Bar */}
      <section className="rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="block font-mono text-[11px] font-medium text-light-on-surface-variant">
              SECTION {section.number} / {questionsConfig.sections.length} ·{' '}
              <span className="font-mono-tabular text-light-primary">
                {answeredRequiredCount} / {requiredItems.length} RATED
              </span>
            </span>
            <p className="truncate font-title text-sm font-semibold text-light-on-surface">
              {section.title}
            </p>
          </div>

          <button
            ref={jumpTriggerRef}
            type="button"
            onClick={handleOpenJumpDrawer}
            aria-haspopup="dialog"
            aria-expanded={jumpDrawerOpen}
            className="inline-flex min-h-[48px] sm:min-h-[40px] shrink-0 items-center gap-1.5 rounded-[6px] border border-light-outline-strong bg-light-surface px-3 font-mono-tabular text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            <span>
              {currentIndex + 1} / {flatItems.length}
            </span>
          </button>
        </div>

        {/* Hairline Cobalt Progress Track */}
        <div
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-light-surface-container-low"
          role="progressbar"
          aria-valuenow={overallPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Overall survey progress"
        >
          <div
            className="h-full rounded-full bg-light-primary transition-all duration-[200ms]"
            style={{ width: `${overallPercent}%` }}
          />
        </div>
      </section>

      {/* Tactile Swiss Daylight Voice Telemetry Strip (strict 1:1 state) */}
      <section
        aria-live="polite"
        className={`rounded-[12px] border px-4 py-3 transition-colors duration-[200ms] ${telemetry.stageClasses}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {telemetry.isListening && (
              <div className="flex h-4 items-end gap-[3px]" aria-hidden="true">
                <span className="eq-bar h-3.5 w-[3px] rounded-full bg-light-secondary" />
                <span className="eq-bar h-4 w-[3px] rounded-full bg-light-secondary" />
                <span className="eq-bar h-3 w-[3px] rounded-full bg-light-secondary" />
                <span className="eq-bar h-4 w-[3px] rounded-full bg-light-secondary" />
                <span className="eq-bar h-2.5 w-[3px] rounded-full bg-light-secondary" />
              </div>
            )}

            <span
              className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wide ${telemetry.badgeClasses}`}
            >
              <BadgeIcon
                className={`h-3.5 w-3.5 ${telemetry.isListening ? 'text-light-secondary' : ''} ${
                  telemetry.spin ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>{telemetry.label}</span>
            </span>
          </div>

          {speechSupported && !telemetry.isListening && onListenNow && (
            <button
              type="button"
              onClick={onListenNow}
              className="inline-flex min-h-[48px] sm:min-h-[36px] items-center gap-1.5 rounded-[6px] border border-light-secondary bg-light-secondary-container px-3 font-label text-xs font-semibold text-light-on-secondary-container transition-colors hover:bg-light-on-secondary-container hover:text-light-on-secondary"
            >
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tap &amp; Speak</span>
            </button>
          )}
        </div>

        <p className={`mt-2 truncate font-body text-xs ${telemetry.textClasses}`}>
          {transcript?.interim || transcript?.final ? (
            <span className="font-medium italic">
              “{transcript.interim || transcript.final}”
            </span>
          ) : voiceNotice?.message ? (
            <span
              className={
                voiceNotice.type === 'error'
                  ? 'font-semibold text-light-on-error-container'
                  : voiceNotice.type === 'warning'
                    ? 'font-medium text-light-on-warning-container'
                    : ''
              }
            >
              {voiceNotice.message}
            </span>
          ) : (
            <span>Wait for the beep and speak your answer, or tap any option below.</span>
          )}
        </p>
      </section>

      {/* Main Tactile Swiss Question Card */}
      <article className="rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-light-outline bg-light-surface px-2.5 py-1 font-mono-tabular text-xs font-semibold text-light-on-surface">
            <span>{item.id}</span>
            <span className="text-light-on-surface-variant" aria-hidden="true">
              ·
            </span>
            <span className="font-medium text-light-on-surface-variant">
              {item.number} / {flatItems.length}
            </span>
          </span>

          {currentResponse && !isCommentsItem && (
            <span
              className={`inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-medium ${
                currentResponse.mode === 'voice'
                  ? 'border-light-secondary bg-light-secondary-container text-light-on-secondary-container'
                  : 'border-light-primary bg-light-primary-container text-light-on-primary-container'
              }`}
            >
              {currentResponse.mode === 'voice' ? (
                <Mic className="h-3 w-3 text-light-secondary" aria-hidden="true" />
              ) : (
                <Hand className="h-3 w-3 text-light-primary" aria-hidden="true" />
              )}
              <span>{currentResponse.mode === 'voice' ? 'VOICE' : 'TAP'}</span>
            </span>
          )}
        </div>

        <h1 className="mt-4 font-headline text-[22px] leading-[28px] sm:text-2xl sm:leading-[30px] font-bold text-light-on-surface">
          {item.text}
        </h1>
        <p className="mt-1.5 font-body text-xs text-light-on-surface-variant">
          {section.description} ({sectionAnswered} / {sectionItems.length} in section)
        </p>

        {/* Answer Input Area by Type */}
        <div className="mt-5">
          {item.type === 'likert_5' && (
            <div
              className="space-y-2.5"
              role="radiogroup"
              aria-label={`Select relevance for ${item.text}`}
            >
              {likertScale.map((opt) => {
                const isSelected = currentResponse?.value === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleManualOptionTap(opt.value, opt.label)}
                    className={`flex min-h-[56px] w-full items-center justify-between rounded-[8px] border px-3.5 py-3 text-left transition-all duration-[100ms] ease-out active:scale-[0.99] ${
                      isSelected
                        ? 'border-2 border-light-primary bg-light-primary-container text-light-on-primary-container'
                        : 'border-light-outline bg-light-surface-container-lowest text-light-on-surface hover:border-light-outline-strong hover:bg-light-surface'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border font-mono-tabular text-sm font-semibold ${
                          isSelected
                            ? 'border-light-primary bg-light-primary text-light-on-primary'
                            : 'border-light-outline bg-light-surface text-light-on-surface'
                        }`}
                      >
                        {opt.value}
                      </span>
                      <span className="font-title text-sm sm:text-base font-semibold">
                        {opt.label}
                      </span>
                    </div>

                    {isSelected && (
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold text-light-primary">
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>Selected</span>
                      </span>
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
                    className={`flex min-h-[56px] items-center justify-center gap-2 rounded-[8px] border px-4 py-3 font-title text-base font-semibold transition-all duration-[100ms] ease-out active:scale-[0.99] ${
                      isSelected
                        ? 'border-2 border-light-primary bg-light-primary-container text-light-on-primary-container'
                        : 'border-light-outline bg-light-surface-container-lowest text-light-on-surface hover:border-light-outline-strong hover:bg-light-surface'
                    }`}
                  >
                    {isSelected && <Check className="h-4 w-4 text-light-primary" aria-hidden="true" />}
                    <span>{opt.label}</span>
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
                className="w-full rounded-[8px] border border-light-outline-strong bg-light-surface-container-low p-3.5 font-body text-sm text-light-on-surface placeholder:text-light-on-surface-variant/60 focus:border-light-primary focus:bg-light-surface-container-lowest"
              />
              <p className="mt-1.5 font-body text-xs text-light-on-surface-variant">
                Optional. Focusing this text box automatically switches to manual mode.
              </p>
            </div>
          )}
        </div>

        {/* Optional per-item expert justification note */}
        {!isCommentsItem && (
          <div className="mt-5 border-t border-light-outline pt-4">
            {!showNoteInput && !currentResponse?.note ? (
              <button
                type="button"
                onClick={() => {
                  onInterruptToManual();
                  setShowNoteInput(true);
                }}
                className="inline-flex min-h-[48px] items-center gap-1.5 font-label text-xs font-semibold text-light-on-surface-variant hover:text-light-primary"
              >
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                <span>Add optional justification note for {item.id}</span>
              </button>
            ) : (
              <div>
                <label
                  htmlFor={`note-${item.id}`}
                  className="mb-1.5 block font-label text-xs font-semibold text-light-on-surface"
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
                  className="min-h-[48px] w-full rounded-[6px] border border-light-outline-strong bg-light-surface-container-low px-3.5 py-2 font-body text-sm text-light-on-surface placeholder:text-light-on-surface-variant/60 focus:border-light-primary focus:bg-light-surface-container-lowest"
                />
              </div>
            )}
          </div>
        )}
      </article>

      {/* Manual Previous / Review / Next Navigation Bar (always clear of bottom dock via pb-32) */}
      <nav aria-label="Question navigation" className="flex items-center justify-between gap-2.5">
        <button
          type="button"
          disabled={isFirst}
          onClick={() => {
            onInterruptToManual();
            onPrev();
          }}
          className="flex min-h-[48px] items-center justify-center gap-1 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-3.5 font-label text-sm font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary disabled:cursor-not-allowed disabled:border-light-outline disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Prev</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onInterruptToManual();
            onGoToReview();
          }}
          className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-[8px] border border-light-primary bg-light-primary-container px-3.5 font-label text-xs sm:text-sm font-semibold text-light-on-primary-container transition-colors hover:bg-light-primary hover:text-light-on-primary"
        >
          <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
          <span className="font-mono-tabular">
            Review ({answeredRequiredCount}/{requiredItems.length})
          </span>
        </button>

        {!isLast ? (
          <button
            type="button"
            onClick={() => {
              onInterruptToManual();
              onNext();
            }}
            className="flex min-h-[48px] items-center justify-center gap-1 rounded-[8px] border border-light-on-surface bg-light-on-surface px-3.5 font-label text-sm font-semibold text-light-surface-container-lowest transition-colors hover:bg-light-primary hover:border-light-primary"
          >
            <span>Next</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onInterruptToManual();
              onGoToReview();
            }}
            className="flex min-h-[48px] items-center justify-center gap-1 rounded-[8px] border border-light-primary bg-light-primary px-3.5 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container"
          >
            <span>Finish</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </nav>

      {/* Question-Jump Navigator Drawer (not mounted when closed) */}
      <QuestionJumpDrawer
        isOpen={jumpDrawerOpen}
        questionsConfig={questionsConfig}
        flatItems={flatItems}
        currentIndex={currentIndex}
        responses={responses}
        additionalComments={additionalComments}
        onClose={() => setJumpDrawerOpen(false)}
        onSelectIndex={(idx) => onJumpToIndex(idx)}
        returnFocusRef={jumpTriggerRef}
      />
    </div>
  );
}
