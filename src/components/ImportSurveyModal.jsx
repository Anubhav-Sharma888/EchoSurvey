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

export default function ImportSurveyModal({
  isOpen,
  isCustomActive,
  onClose,
  onApplyConfig,
  onResetDefault,
}) {
  const fileInputRef = useRef(null);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState('');
  const [draftConfig, setDraftConfig] = useState(null);

  if (!isOpen) return null;

  const handleFileSelected = async (file) => {
    if (!file) return;
    setParsing(true);
    setError('');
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
    const scaleSummary = preset.scale.map((s) => `${s.value} is ${s.label}`).join(', ');
    setDraftConfig({
      ...draftConfig,
      scaleIntro: `Welcome to ${draftConfig.title}. For each item, please rate on a scale from 1 to ${preset.scale.length}, where ${scaleSummary}. You can also say repeat, back, skip, or pause at any time.`,
      scales: {
        ...draftConfig.scales,
        likert_5: preset.scale,
      },
    });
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

  const totalExtractedItems = draftConfig
    ? draftConfig.sections
        .flatMap((s) => s.items)
        .filter((i) => i.id !== 'additional_comments').length
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import PDF or Word Questionnaire"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Import PDF / Word Questionnaire
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-600">
          Upload any <strong>.pdf</strong>, <strong>.docx</strong> (Word), <strong>.txt</strong>, or
          exported <strong>.json</strong> questionnaire. EchoSurvey automatically extracts the
          questions, adapts the rating scale, and generates voice prompts on the fly — 100% locally
          in your browser.
        </p>

        {/* Dropzone / File Picker */}
        <div className="mt-4">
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
            className="flex min-h-[96px] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center transition hover:border-emerald-400 hover:bg-emerald-50/40"
          >
            {parsing ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
                <span className="text-xs font-semibold text-slate-700">
                  Extracting questions &amp; scale…
                </span>
              </>
            ) : (
              <>
                <Upload className="h-6 w-6 text-emerald-600" />
                <span className="text-sm font-semibold text-slate-800">
                  Choose PDF, Word (.docx), or JSON file
                </span>
                <span className="text-[11px] text-slate-500">
                  Processed locally on your device · Zero server uploads
                </span>
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-800 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* Preview & Edit Extracted Questionnaire */}
        {draftConfig && (
          <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Extracted {totalExtractedItems} questions across {draftConfig.sections.length}{' '}
              sections
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Survey Title
              </label>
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
                className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                5-Point Rating Scale Preset
              </label>
              <select
                onChange={(e) => handleScalePresetChange(e.target.value)}
                defaultValue=""
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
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
            </div>

            <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {draftConfig.sections.flatMap((sec) =>
                sec.items
                  .filter((it) => it.id !== 'additional_comments')
                  .map((it) => (
                    <div
                      key={it.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <span className="truncate text-slate-800">
                        <strong className="text-slate-500">{it.id}:</strong> {it.text}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(sec.id, it.id)}
                        aria-label={`Remove ${it.id}`}
                        className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" />
                Save JSON
              </button>

              <button
                type="button"
                disabled={totalExtractedItems === 0}
                onClick={() => {
                  onApplyConfig(draftConfig);
                  setDraftConfig(null);
                  onClose();
                }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                Use This Questionnaire
              </button>
            </div>
          </div>
        )}

        {/* Reset to built-in EV questionnaire */}
        {isCustomActive && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => {
                onResetDefault();
                setDraftConfig(null);
                onClose();
              }}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Built-in EV Sustainability Questionnaire
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
