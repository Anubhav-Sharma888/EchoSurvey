import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Check, Circle } from 'lucide-react';

/**
 * Tactile Swiss Question-Jump Navigator Drawer
 * - Zero hardcoded item IDs: derives all sections, labels, and totals dynamically in O(N) time
 *   with O(1) answered-state lookup so custom PDF/Word surveys work seamlessly.
 * - Does not mount DOM nodes when closed (zero re-render overhead during live voice).
 * - Implements role="dialog", aria-modal="true", Escape-to-close, focus trap, focus return,
 *   and body scroll lock.
 */
export default function QuestionJumpDrawer({
  isOpen,
  questionsConfig,
  flatItems,
  currentIndex,
  responses,
  additionalComments,
  onClose,
  onSelectIndex,
  returnFocusRef,
}) {
  const drawerRef = useRef(null);
  const closeBtnRef = useRef(null);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'unanswered' | 'answered'

  // Lock body scroll, bind Escape & Tab focus trap, and restore trigger focus on close
  useEffect(() => {
    if (!isOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus close button on mount
    const raf = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll(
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
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      returnFocusRef?.current?.focus?.();
    };
  }, [isOpen, onClose, returnFocusRef]);

  // O(N) grouping with O(1) answered lookup
  const { groupedSections, totalCount, answeredCount } = useMemo(() => {
    if (!isOpen) {
      return { groupedSections: [], totalCount: 0, answeredCount: 0 };
    }

    const sectionMap = new Map();
    let answered = 0;

    for (let idx = 0; idx < flatItems.length; idx += 1) {
      const { item, section } = flatItems[idx];
      const secId = section?.id || 'default';
      const fallbackId = `Q${String(idx + 1).padStart(2, '0')}`;
      const displayId = item?.id || fallbackId;
      const isComments = displayId === 'additional_comments';
      const isAnswered = isComments
        ? Boolean(String(additionalComments || '').trim())
        : Boolean(responses && responses[displayId]);

      if (isAnswered) answered += 1;

      if (!sectionMap.has(secId)) {
        sectionMap.set(secId, {
          id: secId,
          number: section?.number ?? sectionMap.size + 1,
          title: section?.title || 'Questions',
          entries: [],
        });
      }

      sectionMap.get(secId).entries.push({
        flatIndex: idx,
        displayId,
        text: item?.text || '',
        isAnswered,
        isCurrent: idx === currentIndex,
        answerLabel: isComments
          ? isAnswered
            ? 'Note'
            : ''
          : responses?.[displayId]?.shortLabel || responses?.[displayId]?.value || '',
      });
    }

    return {
      groupedSections: Array.from(sectionMap.values()),
      totalCount: flatItems.length,
      answeredCount: answered,
    };
  }, [isOpen, flatItems, responses, additionalComments, currentIndex]);

  if (!isOpen) return null;

  const unansweredCount = totalCount - answeredCount;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-light-on-surface/50 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Question Navigator"
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-[16px] sm:rounded-[12px] border border-light-outline bg-light-surface-container-lowest transition-transform duration-[220ms] ease-out"
      >
        {/* Sticky Drawer Header */}
        <header className="shrink-0 border-b border-light-outline bg-light-surface-container-lowest px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="block font-mono text-[11px] font-medium text-light-on-surface-variant">
                QUESTION NAVIGATOR ·{' '}
                <span className="font-mono-tabular text-light-on-surface">
                  {answeredCount} / {totalCount}
                </span>
              </span>
              <h2 className="font-headline text-lg font-bold text-light-on-surface">
                {questionsConfig?.shortTitle || 'Jump to Item'}
              </h2>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close question navigator"
              className="inline-flex h-12 w-12 sm:h-10 sm:w-10 items-center justify-center rounded-[6px] border border-light-outline bg-light-surface-container-lowest text-light-on-surface hover:border-light-outline-strong"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Filter Pills */}
          <div className="mt-3 flex items-center gap-2" role="tablist" aria-label="Filter items">
            {[
              { key: 'all', label: `All (${totalCount})` },
              { key: 'unanswered', label: `Unanswered (${unansweredCount})` },
              { key: 'answered', label: `Answered (${answeredCount})` },
            ].map((tab) => {
              const active = filterMode === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilterMode(tab.key)}
                  className={`min-h-[40px] rounded-[6px] border px-3 font-mono text-xs font-medium transition-colors ${
                    active
                      ? 'border-light-primary bg-light-primary-container text-light-on-primary-container'
                      : 'border-light-outline bg-light-surface text-light-on-surface-variant hover:border-light-outline-strong'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </header>

        {/* Scrollable Section Grid */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {groupedSections.map((sec) => {
            const visibleEntries = sec.entries.filter((e) => {
              if (filterMode === 'unanswered') return !e.isAnswered;
              if (filterMode === 'answered') return e.isAnswered;
              return true;
            });

            if (visibleEntries.length === 0) return null;

            return (
              <section key={sec.id} className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-light-outline pb-1.5">
                  <h3 className="font-title text-sm font-semibold text-light-on-surface">
                    Section {sec.number} — {sec.title}
                  </h3>
                  <span className="font-mono-tabular text-xs text-light-on-surface-variant">
                    {sec.entries.filter((e) => e.isAnswered).length} / {sec.entries.length}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {visibleEntries.map((entry) => (
                    <button
                      key={`${sec.id}-${entry.displayId}`}
                      type="button"
                      onClick={() => {
                        onSelectIndex(entry.flatIndex);
                        onClose();
                      }}
                      className={`flex min-h-[52px] flex-col items-start justify-between rounded-[8px] border px-2.5 py-2 text-left transition-colors ${
                        entry.isCurrent
                          ? 'border-2 border-light-on-surface bg-light-primary-container text-light-on-primary-container'
                          : entry.isAnswered
                            ? 'border-light-primary bg-light-primary-container/60 text-light-on-primary-container hover:bg-light-primary-container'
                            : 'border-light-outline bg-light-surface text-light-on-surface hover:border-light-outline-strong'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="font-mono text-xs font-semibold">{entry.displayId}</span>
                        {entry.isAnswered ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-light-primary" aria-hidden="true" />
                        ) : (
                          <Circle className="h-3 w-3 shrink-0 text-light-outline-strong" aria-hidden="true" />
                        )}
                      </div>
                      <span className="w-full truncate font-body text-[11px] text-light-on-surface-variant">
                        {entry.text}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {/* Legend Footer */}
        <footer className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-light-outline bg-light-surface px-4 py-2.5 font-mono text-[11px] text-light-on-surface-variant">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-light-primary bg-light-primary-container" />
              Answered
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-[3px] border border-light-outline bg-light-surface-container-lowest" />
              Pending
            </span>
          </div>
          <span>Esc to close</span>
        </footer>
      </div>
    </div>
  );
}
