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
    mono: false,
  },
  {
    key: 'expertId',
    label: 'Expert ID (Optional)',
    placeholder: 'e.g., EXP-042',
    required: false,
    type: 'text',
    dictatable: true,
    mono: true,
  },
  {
    key: 'designation',
    label: 'Designation / Role',
    placeholder: 'e.g., Principal EV Battery Engineer',
    required: true,
    type: 'text',
    dictatable: true,
    mono: false,
  },
  {
    key: 'organization',
    label: 'Organization / Institution',
    placeholder: 'e.g., National Mobility Research Institute',
    required: true,
    type: 'text',
    dictatable: true,
    mono: false,
  },
  {
    key: 'expertise',
    label: 'Area of Expertise',
    placeholder: 'e.g., Lifecycle Assessment, Battery Circularity, Grid Integration',
    required: true,
    type: 'text',
    dictatable: true,
    mono: false,
  },
  {
    key: 'experienceYears',
    label: 'Years of Experience',
    placeholder: 'e.g., 12',
    required: true,
    type: 'number',
    dictatable: false,
    mono: true,
  },
  {
    key: 'date',
    label: 'Survey Date',
    placeholder: '',
    required: true,
    type: 'date',
    dictatable: false,
    mono: true,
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
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <section className="rounded-[12px] border border-light-outline bg-light-surface-container-lowest p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] border border-light-primary bg-light-primary-container text-light-on-primary-container">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-headline text-xl font-bold text-light-on-surface">
                Expert Profile
              </h1>
              <p className="font-body text-xs text-light-on-surface-variant">
                Type or tap the mic icon to dictate your respondent details.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-medium text-light-on-surface-variant shrink-0">
            STEP 2 / 3
          </span>
        </div>

        {dictationError && (
          <div
            role="status"
            className="mt-4 rounded-[8px] border border-light-on-warning-container/25 bg-light-warning-container px-3.5 py-2.5 text-xs text-light-on-warning-container"
          >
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
                  className="mb-1.5 flex items-center justify-between text-xs font-semibold text-light-on-surface"
                >
                  <span>
                    {field.label}
                    {field.required && (
                      <span className="ml-1 text-light-on-secondary-container" aria-hidden="true">
                        *
                      </span>
                    )}
                  </span>
                  {isDictating && (
                    <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-light-secondary-container px-2 py-0.5 font-mono text-[11px] font-medium text-light-on-secondary-container">
                      <span
                        className="h-2 w-2 rounded-full bg-light-secondary"
                        aria-hidden="true"
                      />
                      LISTENING
                    </span>
                  )}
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
                    className={`min-h-[48px] w-full rounded-[6px] border px-3.5 py-2.5 text-sm text-light-on-surface placeholder:text-light-on-surface-variant/60 ${
                      field.mono ? 'font-mono' : 'font-body'
                    } ${
                      isMissing
                        ? 'border-light-on-error-container bg-light-error-container/30'
                        : isDictating
                          ? 'border-light-secondary bg-light-secondary-container/40'
                          : 'border-light-outline-strong bg-light-surface-container-lowest focus:border-light-primary'
                    }`}
                  />

                  {speechSupported && field.dictatable && (
                    <button
                      type="button"
                      onClick={() => toggleDictation(field.key)}
                      aria-label={
                        isDictating ? `Stop dictating ${field.label}` : `Dictate ${field.label}`
                      }
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[6px] border transition-colors ${
                        isDictating
                          ? 'border-light-secondary bg-light-secondary-container text-light-secondary'
                          : 'border-light-outline bg-light-surface text-light-on-surface hover:border-light-primary hover:text-light-primary'
                      }`}
                    >
                      {isDictating ? (
                        <MicOff className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <Mic className="h-5 w-5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>

                {isMissing && (
                  <p className="mt-1 font-body text-xs text-light-on-error-container">
                    Please enter {field.label.toLowerCase()}.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Navigation */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            stopActiveDictation();
            onBack();
          }}
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-[8px] border border-light-outline-strong bg-light-surface-container-lowest px-4 py-3 font-label text-sm font-semibold text-light-on-surface transition-colors hover:border-light-primary hover:text-light-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <button
          type="submit"
          className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-[8px] border border-light-primary bg-light-primary px-5 py-3 font-label text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-on-primary-container"
        >
          <span>{preferredMode === 'voice' ? 'Begin Hands-Free Survey' : 'Begin Survey'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
