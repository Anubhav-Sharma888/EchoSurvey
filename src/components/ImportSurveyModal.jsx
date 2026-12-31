import React, { useRef, useState } from 'react';
import {
  Upload,
  X,
  FileText,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Download,
  RotateCcw,
  Loader2,
} from 'lucide-react';
import { parseQuestionnaireFile } from '../engine/documentParser.js';
import { downloadBlobLocally } from '../services/submitter.js';

const SCALE_PRESETS = {
  relevance: {
    label: 'Relevance (Not relevant → Extremely relevant)',
    scale: [
      { value: 1, label: 'Not relevant', shortLabel: '1' },
      { value: 2, label: 'Slightly relevant', shortLabel: '2' },
      { value: 3, label: 'Moderately relevant', shortLabel: '3' },
      { value: 4, label: 'Highly relevant', shortLabel: '4' },
      { value: 5, label: 'Extremely relevant', shortLabel: '5' },
    ],
  },
  agreement: {
    label: 'Agreement (Strongly Disagree → Strongly Agree)',
    scale: [
      { value: 1, label: 'Strongly Disagree', shortLabel: '1' },
      { value: 2, label: 'Disagree', shortLabel: '2' },
      { value: 3, label: 'Neutral', shortLabel: '3' },
      { value: 4, label: 'Agree', shortLabel: '4' },
      { value: 5, label: 'Strongly Agree', shortLabel: '5' },
    ],
  },
  importance: {
    label: 'Importance (Very Low → Very High)',
    scale: [
      { value: 1, label: 'Very Low', shortLabel: '1' },
      { value: 2, label: 'Low', shortLabel: '2' },
      { value: 3, label: 'Moderate', shortLabel: '3' },
      { value: 4, label: 'High', shortLabel: '4' },
      { value: 5, label: 'Very High', shortLabel: '5' },
    ],
  },
};

function formatTypeLabel(type) {
  if (type === 'yes_no') return 'YES / NO';
  if (type === 'short_text') return 'SHORT TEXT';
  return 'LIKERT 5';
}

export default function ImportSurveyModal({
  isOpen,
  isCustomActive,
  onClose,
  onApplyConfig,
  onResetDefault,
}) {
  const fileInputRef = useRef(null);
  const [parsing, setParsing] = useState(false);
  const [sourceFileName, setSourceFileName] = useState('');
  const [error, setError] = useState('');
  const [draftConfig, setDraftConfig] = useState(null);

  if (!isOpen) return null;

  const handleFileSelected = async (file) => {
    if (!file) return;
    setParsing(true);
    setError('');
    setSourceFileName(file.name || '');
    try {
      const config = await parseQuestionnaireFile(file);
      setDraftConfig(config);
    } catch (err) {
      setError(err?.message || 'Could not parse this document.');
      setDraftConfig(null);
    } finally {
      setParsing(false);
    }
  };

  const handleScalePresetChange = (presetKey) => {
    const preset = SCALE_PRESETS[presetKey];
    if (!preset || !draftConfig) return;
    const scaleSummary = preset.scale.map((s) => s.label).join(', ');
    setDraftConfig({
      ...draftConfig,
      scaleIntro: `Welcome to ${draftConfig.title}. For each item, please answer using one of these options: ${scaleSummary}. After each question, wait for the beep and speak your answer. I will confirm what I selected. If I record the wrong answer, just say wrong or go back on the next question to change it.`,
      scales: {
        ...draftConfig.scales,
        likert_5: preset.scale,
      },
    });
  };

  const handleUpdateItemText = (secId, itemId, nextText) => {
    if (!draftConfig) return;
    const updatedSections = draftConfig.sections.map((sec) =>
      sec.id === secId
        ? {
            ...sec,
            items: sec.items.map((it) => (it.id === itemId ? { ...it, text: nextText } : it)),
          }
        : sec
    );
    setDraftConfig({ ...draftConfig, sections: updatedSections });
  };

  const handleRemoveItem = (secId, itemId) => {
    if (!draftConfig) return;
    const updatedSections = draftConfig.sections
      .map((sec) =>
        sec.id === secId
          ? { ...sec, items: sec.items.filter((it) => it.id !== itemId) }
          : sec
      )
      .filter((sec) => sec.items.length > 0);
    setDraftConfig({ ...draftConfig, sections: updatedSections });
  };

  const handleExportJson = () => {
    if (!draftConfig) return;
    const blob = new Blob([JSON.stringify(draftConfig, null, 2)], {
      type: 'application/json',
    });
    const safeName = (draftConfig.title || 'survey')
      .replace(/[^a-z0-9]+/gi, '_')
      .toLowerCase()
      .slice(0, 32);
    downloadBlobLocally(blob, `${safeName}_echosurvey.json`);
  };

  const extractedRows = draftConfig
    ? draftConfig.sections.flatMap((sec) =>
        sec.items
          .filter((it) => it.id !== 'additional_comments')
          .map((it) => ({ sectionId: sec.id, sectionTitle: sec.title, item: it }))
      )
    : [];

  const totalExtractedItems = extractedRows.length;
  const totalSections = draftConfig
    ? draftConfig.sections.filter((s) => s.id !== 'sec_comments').length
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-light-on-surface/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="PDF and Word Questionnaire Import Review"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[16px] sm:rounded-[12px] border border-light-outline bg-light-surface-container-lowest">
        {/* Sticky Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 border-b border-light-outline bg-light-surface-container-lowest px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] border border-light-outline bg-light-surface text-light-primary"
              aria-hidden="true"
            >
              <FileText className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <span className="block font-mono text-[11px] font-medium text-light-on-surface-variant">
                SCHEMA EXTRACTION REVIEW
              </span>
              <h2 className="truncate font-headline text-lg font-bold text-light-on-surface">
                PDF / Word Import Review
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-12 w-12 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-[6px] border border-light-outline bg-light-surface-container-lowest text-light-on-surface transition-colors hover:border-light-outline-strong"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {/* Independently Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 space-y-5">
          <p className="font-body text-sm leading-5 text-light-on-surface-variant">
            Upload a <span className="font-mono text-xs text-light-on-surface">.pdf</span>,{' '}
            <span className="font-mono text-xs text-light-on-surface">.docx</span>,{' '}
            <span className="font-mono text-xs text-light-on-surface">.txt</span>, or exported{' '}
            <span className="font-mono text-xs text-light-on-surface">.json</span> questionnaire.
            Parsing runs locally in your browser with zero server uploads.
          </p>

          {/* Dropzone / File Picker */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,.json"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
              className="hidden"
            />
            <button
              type="button"
              disabled={parsing}
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[108px] w-full flex-col items-center justify-center gap-2 rounded-[12px] border-2 border-dashed border-light-outline-strong bg-light-surface-container-low p-5 text-center transition-colors hover:border-light-primary hover:bg-light-primary-container/40 disabled:opacity-60"
            >
              {parsing ? (
                <>
                  <Loader2
                    className="h-6 w-6 animate-spin text-light-primary"
                    aria-hidden="true"
                  />
                  <span className="font-label text-sm font-semibold text-light-on-surface">
                    Extracting questions and scale…
                  </span>
                </>
              ) : (
                <>
                  <Upload className="h-6 w-6 text-light-primary" aria-hidden="true" />
                  <span className="font-title text-sm font-semibold text-light-on-surface">
                    {sourceFileName
                      ? `Re-upload file (loaded: ${sourceFileName})`
                      : 'Select PDF, Word (.docx), TXT, or JSON file'}
                  </span>
                  <span className="font-mono text-xs text-light-on-surface-variant">
                    Client-side parser · Zero server uploads
                  </span>
                </>
              )}
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[8px] border border-light-on-error-container/20 bg-light-error-container p-3.5 text-sm text-light-on-error-container"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Extracted Schema Preview & Edit (strictly real parser outputs only) */}
          {draftConfig && (
            <div className="space-y-5 border-t border-light-outline pt-5">
              {/* Real Extraction Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-[8px] border border-light-outline bg-light-surface p-3">
                  <span className="block font-mono text-[11px] font-medium text-light-on-surface-variant">
                    EXTRACTED ITEMS
                  </span>
                  <span className="font-mono-tabular text-lg font-semibold text-light-on-surface">
                    {totalExtractedItems}
                  </span>
                </div>
                <div className="rounded-[8px] border border-light-outline bg-light-surface p-3">
                  <span className="block font-mono text-[11px] font-medium text-light-on-surface-variant">
                    SECTIONS
                  </span>
                  <span className="font-mono-tabular text-lg font-semibold text-light-on-surface">
                    {totalSections}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-1 rounded-[8px] border border-light-success/30 bg-light-success-container p-3 flex items-center gap-2">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-light-on-success-container"
                    aria-hidden="true"
                  />
                  <span className="font-label text-xs font-semibold text-light-on-success-container">
                    Schema ready for review
                  </span>
                </div>
              </div>

              {/* Metadata Controls */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-xs font-semibold text-light-on-surface">
                    Survey Title
                  </span>
                  <input
                    type="text"
                    value={draftConfig.title}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        title: e.target.value,
                        shortTitle:
                          e.target.value.length > 34
                            ? `${e.target.value.slice(0, 31).trim()}…`
                            : e.target.value,
                      })
                    }
                    className="min-h-[48px] w-full rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3 text-sm text-light-on-surface focus:border-light-primary"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-xs font-semibold text-light-on-surface">
                    5-Point Rating Scale Preset
                  </span>
                  <select
                    onChange={(e) => handleScalePresetChange(e.target.value)}
                    defaultValue=""
                    className="min-h-[48px] w-full rounded-[6px] border border-light-outline-strong bg-light-surface-container-lowest px-3 text-sm text-light-on-surface focus:border-light-primary"
                  >
                    <option value="" disabled>
                      Detected: {draftConfig.scales.likert_5.map((s) => s.label).join(' → ')}
                    </option>
                    {Object.entries(SCALE_PRESETS).map(([key, preset]) => (
                      <option key={key} value={key}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Extracted Items: Responsive Cards on Mobile (<768px), Swiss Table on Desktop (>=768px) */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-xs font-medium text-light-on-surface-variant">
                    EXTRACTED PARAMETERS ({totalExtractedItems})
                  </span>
                  <span className="font-body text-xs text-light-on-surface-variant">
                    Edit text inline or remove unwanted rows
                  </span>
                </div>

                {/* Mobile Card Stack (< 768px) — zero horizontal overflow at 390px */}
                <div className="space-y-2.5 md:hidden">
                  {extractedRows.map(({ sectionId, sectionTitle, item }) => (
                    <div
                      key={`${sectionId}-${item.id}`}
                      className="rounded-[8px] border border-light-outline bg-light-surface p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="rounded-[6px] border border-light-outline bg-light-surface-container-lowest px-2 py-0.5 font-mono text-xs font-semibold text-light-on-surface">
                            {item.id}
                          </span>
                          <span className="rounded-[6px] border border-light-primary bg-light-primary-container px-2 py-0.5 font-mono text-[11px] font-medium text-light-on-primary-container">
                            {formatTypeLabel(item.type)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(sectionId, item.id)}
                          aria-label={`Remove ${item.id}`}
                          className="inline-flex h-12 w-12 items-center justify-center rounded-[6px] border border-light-outline bg-light-surface-container-lowest text-light-on-surface-variant hover:border-light-on-error-container hover:bg-light-error-container hover:text-light-on-error-container"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={item.text}
                        aria-label={`Edit question text for ${item.id}`}
                        onChange={(e) =>
                          handleUpdateItemText(sectionId, item.id, e.target.value)
                        }
                        className="min-h-[48px] w-full rounded-[6px] border border-light-outline bg-light-surface-container-lowest px-3 text-sm text-light-on-surface focus:border-light-primary"
                      />
                      <span className="block font-mono text-[11px] text-light-on-surface-variant">
                        Section: {sectionTitle}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Desktop Swiss Table (>= 768px) */}
                <div className="hidden md:block overflow-hidden rounded-[8px] border border-light-outline">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-light-outline bg-light-surface-container-low font-mono text-xs font-semibold text-light-on-surface-variant">
                        <th className="w-24 px-3 py-2.5">ID</th>
                        <th className="px-3 py-2.5">PARAMETER / QUESTION</th>
                        <th className="w-32 px-3 py-2.5">TYPE</th>
                        <th className="w-16 px-3 py-2.5 text-right">DEL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline bg-light-surface-container-lowest text-sm">
                      {extractedRows.map(({ sectionId, item }) => (
                        <tr
                          key={`${sectionId}-${item.id}`}
                          className="hover:bg-light-surface transition-colors"
                        >
                          <td className="px-3 py-2 font-mono text-xs font-semibold text-light-on-surface">
                            {item.id}
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={item.text}
                              aria-label={`Edit question text for ${item.id}`}
                              onChange={(e) =>
                                handleUpdateItemText(sectionId, item.id, e.target.value)
                              }
                              className="min-h-[38px] w-full rounded-[6px] border border-transparent bg-transparent px-2 text-sm text-light-on-surface hover:border-light-outline focus:border-light-primary focus:bg-light-surface-container-lowest"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <span className="inline-block rounded-[6px] border border-light-primary bg-light-primary-container px-2 py-0.5 font-mono text-[11px] font-medium text-light-on-primary-container">
                              {formatTypeLabel(item.type)}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(sectionId, item.id)}
                              aria-label={`Remove ${item.id}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] text-light-on-surface-variant hover:bg-light-error-container hover:text-light-on-error-container"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Action Bar */}
        <footer className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 border-t border-light-outline bg-light-surface px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            {isCustomActive && (
              <button
                type="button"
                onClick={() => {
                  onResetDefault();
                  setDraftConfig(null);
                  setSourceFileName('');
                  onClose();
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-3.5 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Restore Built-in EV Survey</span>
              </button>
            )}

            {draftConfig && (
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-3.5 font-label text-xs font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Save JSON</span>
              </button>
            )}
          </div>

          <div className="flex flex-1 sm:flex-initial items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[48px] items-center justify-center rounded-[8px] border border-light-outline bg-light-surface-container-lowest px-4 font-label text-sm font-semibold text-light-on-surface hover:border-light-outline-strong"
            >
              Cancel
            </button>

            {draftConfig && (
              <button
                type="button"
                disabled={totalExtractedItems === 0}
                onClick={() => {
                  onApplyConfig(draftConfig);
                  setDraftConfig(null);
                  setSourceFileName('');
                  onClose();
                }}
                className="inline-flex min-h-[48px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-[8px] border border-light-primary bg-light-primary px-5 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container disabled:cursor-not-allowed disabled:border-light-outline disabled:bg-light-disabled-bg disabled:text-light-on-disabled"
              >
                <span>Use This Questionnaire</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
