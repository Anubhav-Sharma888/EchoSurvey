/**
 * Temporary Track B stub for response validation.
 * Track B will replace this file on merge with full NLU/rule-based validation.
 *
 * Signature contract:
 * export async function validateResponse(transcript, question, options)
 * -> { status: 'valid' | 'ambiguous' | 'command', value, label, note, command, clarificationPrompt }
 */

const LIKERT_LABELS = {
  1: 'Not relevant',
  2: 'Slightly relevant',
  3: 'Moderately relevant',
  4: 'Highly relevant',
  5: 'Extremely relevant',
};

const COMMAND_PATTERNS = [
  { command: 'repeat', regex: /\b(repeat|say again|again|pardon)\b/i },
  { command: 'back', regex: /\b(back|previous|go back)\b/i },
  { command: 'skip', regex: /\b(skip|next|pass)\b/i },
  { command: 'pause', regex: /\b(pause|stop|hold on|wait)\b/i },
];

export async function validateResponse(transcript, question, options = {}) {
  const raw = String(transcript || '').trim();
  const normalized = raw.toLowerCase();

  if (!normalized) {
    return {
      status: 'ambiguous',
      value: null,
      label: null,
      note: '',
      command: null,
      clarificationPrompt: 'I did not catch that. Please say a rating from 1 to 5, or say repeat or skip.',
    };
  }

  for (const { command, regex } of COMMAND_PATTERNS) {
    if (regex.test(normalized)) {
      return {
        status: 'command',
        value: null,
        label: null,
        note: '',
        command,
        clarificationPrompt: null,
      };
    }
  }

  const qType = question?.type || 'likert_5';

  if (qType === 'likert_5') {
    const numberMap = [
      { value: 5, regex: /\b(5|five|extremely relevant|extremely|very high|highest|essential)\b/i },
      { value: 1, regex: /\b(1|one|not relevant|irrelevant|very low|lowest|not important)\b/i },
      { value: 4, regex: /\b(4|four|highly relevant|highly|high)\b/i },
      { value: 3, regex: /\b(3|three|moderately relevant|moderately|moderate|medium|average)\b/i },
      { value: 2, regex: /\b(2|two|slightly relevant|slightly|low)\b/i },
    ];

    for (const entry of numberMap) {
      if (entry.regex.test(normalized)) {
        const label =
          options?.scale?.find((s) => s.value === entry.value)?.label ||
          LIKERT_LABELS[entry.value];
        return {
          status: 'valid',
          value: entry.value,
          label,
          note: raw,
          command: null,
          clarificationPrompt: null,
        };
      }
    }

    return {
      status: 'ambiguous',
      value: null,
      label: null,
      note: '',
      command: null,
      clarificationPrompt: `I heard "${raw}". Please say a single number from 1 to 5.`,
    };
  }

  if (qType === 'yes_no') {
    if (/\b(yes|yeah|yep|true|affirmative)\b/i.test(normalized)) {
      return {
        status: 'valid',
        value: 'yes',
        label: 'Yes',
        note: raw,
        command: null,
        clarificationPrompt: null,
      };
    }
    if (/\b(no|nope|false|negative)\b/i.test(normalized)) {
      return {
        status: 'valid',
        value: 'no',
        label: 'No',
        note: raw,
        command: null,
        clarificationPrompt: null,
      };
    }
    return {
      status: 'ambiguous',
      value: null,
      label: null,
      note: '',
      command: null,
      clarificationPrompt: `I heard "${raw}". Please answer yes or no.`,
    };
  }

  // short_text
  return {
    status: 'valid',
    value: raw,
    label: raw,
    note: '',
    command: null,
    clarificationPrompt: null,
  };
}
