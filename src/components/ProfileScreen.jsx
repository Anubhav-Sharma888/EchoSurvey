import React, { useRef, useState } from 'react';
import { Mic, MicOff, ArrowRight, ArrowLeft, UserCheck } from 'lucide-react';
import { startFieldDictation } from '../engine/voiceController.js';

const FIELDS = [
  {
    key: 'name',
    label: 'Full Name',
    placeholder: 'e.g., Dr. Priya Nair',
    required: true,
    type: 'text',
    dictatable: true,
  },
  {
    key: 'expertId',
    label: 'Expert ID (Optional)',
    placeholder: 'e.g., EXP-042',
    required: false,
    type: 'text',
    dictatable: true,
  },
  {
    key: 'designation',
    label: 'Designation / Role',
    placeholder: 'e.g., Principal EV Battery Engineer',
    required: true,
    type: 'text',
    dictatable: true,
  },
  {
    key: 'organization',
    label: 'Organization / Institution',
    placeholder: 'e.g., National Mobility Research Institute',
    required: true,
    type: 'text',
    dictatable: true,
  },
  {
    key: 'expertise',
    label: 'Area of Expertise',
    placeholder: 'e.g., Lifecycle Assessment, Battery Circularity, Grid Integration',
    required: true,
    type: 'text',
    dictatable: true,
  },
  {
    key: 'experienceYears',
    label: 'Years of Experience',
    placeholder: 'e.g., 12',
    required: true,
    type: 'number',
    dictatable: false,
  },
  {
    key: 'date',
    label: 'Survey Date',
    placeholder: '',
    required: true,
    type: 'date',
    dictatable: false,
  },
];

export default function ProfileScreen({
  profile,
  speechSupported,
  preferredMode,
  onChange,
  onBack,
  onContinue,
}) {
  const [dictatingField, setDictatingField] = useState(null);
  const [dictationError, setDictationError] = useState('');
  const [touched, setTouched] = useState(false);
  const stopDictationRef = useRef(null);

  const stopActiveDictation = () => {
    if (stopDictationRef.current) {
      stopDictationRef.current();
      stopDictationRef.current = null;
    }
    setDictatingField(null);
  };

  const toggleDictation = (fieldKey) => {
    setDictationError('');
    if (dictatingField === fieldKey) {
      stopActiveDictation();
      return;
    }

    stopActiveDictation();
    setDictatingField(fieldKey);

    stopDictationRef.current = startFieldDictation({
      onInterim: (text) => {
        onChange(fieldKey, text);
      },
      onResult: (text) => {
        onChange(fieldKey, text);
      },
      onError: (err) => {
        setDictationError(`Dictation stopped: ${err}`);
        setDictatingField(null);
      },
      onEnd: () => {
        setDictatingField(null);
        stopDictationRef.current = null;
      },
    });
  };

  const missingRequired = FIELDS.filter(
    (f) => f.required && !String(profile[f.key] ?? '').trim()
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    stopActiveDictation();
    setTouched(true);
    if (missingRequired.length > 0) return;
    onContinue();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Expert Profile</h1>
            <p className="text-xs text-slate-500">
              Type or tap the mic icon to dictate your details.
            </p>
          </div>
        </div>

        {dictationError && (
          <div className="mt-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 ring-1 ring-amber-200">
            {dictationError}
          </div>
        )}

        <div className="mt-5 space-y-4">
          {FIELDS.map((field) => {
            const isMissing =
              touched && field.required && !String(profile[field.key] ?? '').trim();
            const isDictating = dictatingField === field.key;

            return (
              <div key={field.key}>
                <label
                  htmlFor={`profile-${field.key}`}
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  {field.label}
                  {field.required && <span className="ml-1 text-rose-600">*</span>}
                </label>

                <div className="relative flex items-center gap-2">
                  <input
                    id={`profile-${field.key}`}
                    type={field.type}
                    min={field.type === 'number' ? 0 : undefined}
                    max={field.type === 'number' ? 80 : undefined}
                    value={profile[field.key] ?? ''}
                    placeholder={field.placeholder}
                    onFocus={() => {
                      if (dictatingField && dictatingField !== field.key) {
                        stopActiveDictation();
                      }
                    }}
                    onChange={(e) => onChange(field.key, e.target.value)}
                    className={`min-h-[48px] w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                      isMissing
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                        : isDictating
                          ? 'border-emerald-500 ring-2 ring-emerald-200'
                          : 'border-slate-300 focus:border-emerald-500 focus:ring-emerald-100'
                    }`}
                  />

                  {speechSupported && field.dictatable && (
                    <button
                      type="button"
                      onClick={() => toggleDictation(field.key)}
                      aria-label={
                        isDictating ? `Stop dictating ${field.label}` : `Dictate ${field.label}`
                      }
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border transition ${
                        isDictating
                          ? 'border-rose-500 bg-rose-50 text-rose-600'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700'
                      }`}
                    >
                      {isDictating ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                    </button>
                  )}
                </div>

                {isMissing && (
                  <p className="mt-1 text-xs text-rose-600">Please enter {field.label.toLowerCase()}.</p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Navigation */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            stopActiveDictation();
            onBack();
          }}
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <button
          type="submit"
          className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99]"
        >
          {preferredMode === 'voice' ? 'Begin Hands-Free Survey' : 'Begin Survey'}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </form>
  );
}
