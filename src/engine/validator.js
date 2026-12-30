/**
 * Two-Layer Answer Validator (Track B)
 *
 * Layer 1: Zero-cost, instant local rules (commands, digits, spoken words,
 *          STT homophones, dynamic options.scale labels, default EV relevance
 *          labels, yes/no mapping, short_text acceptance, note extraction).
 * Layer 2: Optional AI proxy hook triggered ONLY when Layer 1 returns
 *          'ambiguous' and options.aiFallbackUrl is provided. Never sends PII.
 */

const DEFAULT_LIKERT_SCALE = [
  { value: 1, label: 'Not relevant', shortLabel: 'Not rel.' },
  { value: 2, label: 'Slightly relevant', shortLabel: 'Slightly' },
  { value: 3, label: 'Moderately relevant', shortLabel: 'Moderately' },
  { value: 4, label: 'Highly relevant', shortLabel: 'Highly' },
  { value: 5, label: 'Extremely relevant', shortLabel: 'Extremely' },
];

const DEFAULT_YES_NO_SCALE = [
  { value: 'yes', label: 'Yes', shortLabel: 'Yes' },
  { value: 'no', label: 'No', shortLabel: 'No' },
];

const DEFAULT_LIKERT_PHRASES = [
  { phrase: 'not relevant', value: 1 },
  { phrase: 'not at all relevant', value: 1 },
  { phrase: 'irrelevant', value: 1 },
  { phrase: 'slightly relevant', value: 2 },
  { phrase: 'slightly', value: 2 },
  { phrase: 'slight', value: 2 },
  { phrase: 'moderately relevant', value: 3 },
  { phrase: 'moderately', value: 3 },
  { phrase: 'moderate', value: 3 },
  { phrase: 'highly relevant', value: 4 },
  { phrase: 'highly', value: 4 },
  { phrase: 'high', value: 4 },
  { phrase: 'extremely relevant', value: 5 },
  { phrase: 'extremely', value: 5 },
  { phrase: 'extreme', value: 5 },
];

const STRONG_NUMBER_WORDS = [
  { pattern: /\b1\b/g, value: 1 },
  { pattern: /\bone\b/g, value: 1 },
  { pattern: /\bwon\b/g, value: 1 },
  { pattern: /\b2\b/g, value: 2 },
  { pattern: /\btwo\b/g, value: 2 },
  { pattern: /\b3\b/g, value: 3 },
  { pattern: /\bthree\b/g, value: 3 },
  { pattern: /\btree\b/g, value: 3 },
  { pattern: /\b4\b/g, value: 4 },
  { pattern: /\bfour\b/g, value: 4 },
  { pattern: /\b5\b/g, value: 5 },
  { pattern: /\bfive\b/g, value: 5 },
];

const SOFT_HOMOPHONES = [
  { pattern: /\b(?:to|too|tu)\b/g, value: 2 },
  { pattern: /\b(?:free|thee)\b/g, value: 3 },
  { pattern: /\b(?:for|fore|floor)\b/g, value: 4 },
  { pattern: /\b(?:fine|hive)\b/g, value: 5 },
];

const YES_PATTERN = /\b(yes|yeah|yep|yup|correct|confirm|confirmed|sure|affirmative)\b/gi;
const NO_PATTERN = /\b(no|nope|negative)\b/gi;

const COMMAND_RULES = [
  { command: 'repeat', pattern: /\b(say\s+again|say\s+that\s+again|repeat(?:\s+(?:that|this|it|question|please))?)\b/i },
  {
    command: 'back',
    pattern: /\b(go\s+back|previous(?:\s+(?:one|question|item|response|answer))?|back|wrong(?:\s+(?:response|answer|option|one))?|revert(?:\s+back)?|undo|change\s+(?:previous|last))\b/i,
  },
  { command: 'skip', pattern: /\b(skip(?:\s+(?:this|it|one|question))?)\b/i },
  { command: 'pause', pattern: /\b(pause|stop)\b/i },
];

const AI_TIMEOUT_MS = 5000;

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getEffectiveScale(questionType, providedScale) {
  if (Array.isArray(providedScale) && providedScale.length > 0) {
    return providedScale;
  }
  if (questionType === 'yes_no') return DEFAULT_YES_NO_SCALE;
  if (questionType === 'likert_5') return DEFAULT_LIKERT_SCALE;
  return [];
}

function findScaleItem(scale, value) {
  if (!Array.isArray(scale)) return null;
  return scale.find((s) => String(s.value).toLowerCase() === String(value).toLowerCase()) || null;
}

function detectCommand(text) {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;

  const wordCount = cleaned.split(' ').length;
  // Treat as command when phrase is concise (avoids false positives inside long free-text notes)
  if (wordCount > 6) return null;

  for (const rule of COMMAND_RULES) {
    if (rule.pattern.test(cleaned)) {
      // Ensure command is the primary intent, not "4, don't skip"
      if (/\b[1-5]\b|\b(one|two|three|four|five)\b/i.test(cleaned) && rule.command !== 'back') {
        continue;
      }
      return rule.command;
    }
  }
  return null;
}

function buildDynamicPhraseList(scale) {
  const phrases = [];
  for (const item of scale) {
    if (item.label) {
      phrases.push({ phrase: String(item.label).toLowerCase().trim(), value: item.value });
    }
    if (item.shortLabel) {
      phrases.push({ phrase: String(item.shortLabel).toLowerCase().trim(), value: item.value });
    }
  }
  // Match longer phrases before shorter substrings (e.g. "not relevant" before "relevant")
  return phrases
    .filter((p) => p.phrase.length > 0)
    .sort((a, b) => b.phrase.length - a.phrase.length);
}

function extractRemainingNote(originalText, matchedSpans) {
  if (!matchedSpans || matchedSpans.length === 0) return '';

  // Sort spans descending to strip from right to left without shifting indices
  const sorted = [...matchedSpans].sort((a, b) => b.start - a.start);
  let remaining = originalText;

  // Merge overlapping spans
  const merged = [];
  for (const span of sorted) {
    if (merged.length === 0) {
      merged.push({ ...span });
    } else {
      const prev = merged[merged.length - 1];
      if (span.end >= prev.start) {
        prev.start = Math.min(prev.start, span.start);
        prev.end = Math.max(prev.end, span.end);
      } else {
        merged.push({ ...span });
      }
    }
  }

  for (const span of merged) {
    remaining = remaining.slice(0, span.start) + ' ' + remaining.slice(span.end);
  }

  remaining = remaining
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:!?()\-–—]+/, '')
    .replace(/^(?:because|since|as|note|comment|rating|score|option|number|is|its|it's|that's|i say|i think|i would say)\b[\s,.;:!?()\-–—]*/i, '')
    .replace(/^[\s,.;:!?()\-–—]+/, '')
    .replace(/[\s,.;:!?()\-–—]+$/, '')
    .trim();

  return remaining;
}

function maskRange(str, start, end) {
  return str.slice(0, start) + ' '.repeat(end - start) + str.slice(end);
}

function validateLikert5(raw, scale) {
  const lower = raw.toLowerCase();
  let working = lower;
  const matches = []; // { value, start, end }
  const seenValues = new Set();

  const recordMatch = (value, start, end, mask = false) => {
    matches.push({ value, start, end });
    seenValues.add(String(value));
    if (mask) {
      working = maskRange(working, start, end);
    }
  };

  // 1. Dynamic labels from options.scale first (supports custom future questionnaires)
  const dynamicPhrases = buildDynamicPhraseList(scale);
  for (const { phrase, value } of dynamicPhrases) {
    const regex = new RegExp(`\\b${escapeRegex(phrase)}\\b`, 'gi');
    let m;
    while ((m = regex.exec(working)) !== null) {
      recordMatch(value, m.index, m.index + m[0].length, true);
    }
  }

  // 2. Default EV relevance phrases (in case options.scale is custom or empty)
  for (const { phrase, value } of DEFAULT_LIKERT_PHRASES) {
    const regex = new RegExp(`\\b${escapeRegex(phrase)}\\b`, 'gi');
    let m;
    while ((m = regex.exec(working)) !== null) {
      recordMatch(value, m.index, m.index + m[0].length, true);
    }
  }

  // 3. Digits, spoken words, and unambiguous homophones (won, tree)
  for (const { pattern, value } of STRONG_NUMBER_WORDS) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(working)) !== null) {
      recordMatch(value, m.index, m.index + m[0].length, true);
    }
  }

  // 4. Contextual soft homophones ('to', 'too', 'for')
  // Detect in choice patterns ("for or five", "to or tree") OR when leading/standalone
  const choiceRegex = /\b(?:to|too|for)\s+(?:or|maybe|slash|\/)\s+(?:to|too|for|won|one|two|three|tree|four|five|[1-5])\b|\b(?:won|one|two|three|tree|four|five|[1-5])\s+(?:or|maybe|slash|\/)\s+(?:to|too|for)\b/gi;
  const hasChoiceHomophone = choiceRegex.test(lower);
  const trimmedWords = lower.replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const isStandaloneOrLeadingHomophone =
    trimmedWords.length > 0 &&
    (['to', 'too', 'tu', 'free', 'thee', 'for', 'fore', 'floor', 'fine', 'hive'].includes(trimmedWords[0]) &&
      (trimmedWords.length <= 3 || /^(?:to|too|tu|free|thee|for|fore|floor|fine|hive)\s*[,.;:\-–—]/i.test(raw.trim()) || /^(?:to|too|tu|free|thee|for|fore|floor|fine|hive)\s+(?:because|since|as|it)\b/i.test(raw.trim())));

  if (hasChoiceHomophone || (seenValues.size === 0 && isStandaloneOrLeadingHomophone)) {
    for (const { pattern, value } of SOFT_HOMOPHONES) {
      pattern.lastIndex = 0;
      let m;
      while ((m = pattern.exec(working)) !== null) {
        if (hasChoiceHomophone) {
          recordMatch(value, m.index, m.index + m[0].length, true);
        } else if (m.index === raw.toLowerCase().search(/\S/)) {
          recordMatch(value, m.index, m.index + m[0].length, true);
          break;
        }
      }
    }
  }

  // Also handle "rating/number/score <to|too|for>"
  if (seenValues.size === 0) {
    const prefixedHomophone = /\b(?:rating|score|number|option)\s+(to|too|for)\b/i.exec(working);
    if (prefixedHomophone) {
      const word = prefixedHomophone[1].toLowerCase();
      const value = word === 'for' ? 4 : 2;
      recordMatch(value, prefixedHomophone.index, prefixedHomophone.index + prefixedHomophone[0].length, true);
    }
  }

  // 5. Scale-aware glued-digit recovery (e.g., user repeats "3" -> STT produces "33" or "32")
  // When scale values are single digits (e.g. 1..5), extract the LATEST valid digit from glued numbers.
  if (seenValues.size === 0) {
    const numericScaleVals = scale
      .map((s) => Number(s.value))
      .filter((n) => Number.isFinite(n));
    const maxScaleVal = numericScaleVals.length > 0 ? Math.max(...numericScaleVals) : 5;
    const minScaleVal = numericScaleVals.length > 0 ? Math.min(...numericScaleVals) : 1;

    if (maxScaleVal <= 9 && minScaleVal >= 0) {
      const gluedMatch = working.match(/\b([0-9]{2,6})\b/);
      if (gluedMatch) {
        const digits = gluedMatch[1]
          .split('')
          .map((d) => Number(d))
          .filter((n) => n >= minScaleVal && n <= maxScaleVal);
        if (digits.length > 0) {
          const latestDigit = digits[digits.length - 1];
          recordMatch(latestDigit, gluedMatch.index, gluedMatch.index + gluedMatch[0].length, true);
        }
      }
    }
  }

  if (seenValues.size > 1) {
    const valuesList = Array.from(seenValues).join(' and ');
    return {
      status: 'ambiguous',
      value: null,
      label: '',
      note: '',
      command: null,
      clarificationPrompt: `I heard more than one rating (${valuesList}). Please give a single rating from 1 to 5.`,
    };
  }

  if (seenValues.size === 0) {
    const labelSummary = scale.map((s) => `${s.value} (${s.label})`).join(', ');
    return {
      status: 'ambiguous',
      value: null,
      label: '',
      note: '',
      command: null,
      clarificationPrompt: `I could not understand your rating. Please say a number or label: ${labelSummary}.`,
    };
  }

  const chosenValue = matches[0].value;
  const scaleItem = findScaleItem(scale, chosenValue);
  const label = scaleItem ? scaleItem.label : String(chosenValue);
  const note = extractRemainingNote(raw, matches);

  return {
    status: 'valid',
    value: scaleItem ? scaleItem.value : chosenValue,
    label,
    note,
    command: null,
    clarificationPrompt: '',
  };
}

function validateYesNo(raw, scale) {
  const matches = [];
  const seen = new Set();

  YES_PATTERN.lastIndex = 0;
  let m;
  while ((m = YES_PATTERN.exec(raw)) !== null) {
    matches.push({ value: 'yes', start: m.index, end: m.index + m[0].length });
    seen.add('yes');
  }

  NO_PATTERN.lastIndex = 0;
  while ((m = NO_PATTERN.exec(raw)) !== null) {
    matches.push({ value: 'no', start: m.index, end: m.index + m[0].length });
    seen.add('no');
  }

  if (seen.size > 1) {
    return {
      status: 'ambiguous',
      value: null,
      label: '',
      note: '',
      command: null,
      clarificationPrompt: 'I heard both yes and no. Please answer clearly with either Yes or No.',
    };
  }

  if (seen.size === 0) {
    return {
      status: 'ambiguous',
      value: null,
      label: '',
      note: '',
      command: null,
      clarificationPrompt: 'Please answer Yes or No.',
    };
  }

  const value = matches[0].value;
  const scaleItem = findScaleItem(scale, value);
  const label = scaleItem ? scaleItem.label : value === 'yes' ? 'Yes' : 'No';
  const note = extractRemainingNote(raw, matches);

  return {
    status: 'valid',
    value,
    label,
    note,
    command: null,
    clarificationPrompt: '',
  };
}

function validateShortText(raw) {
  const trimmed = raw.trim();
  if (trimmed.length > 2) {
    return {
      status: 'valid',
      value: trimmed,
      label: trimmed,
      note: '',
      command: null,
      clarificationPrompt: '',
    };
  }
  return {
    status: 'ambiguous',
    value: null,
    label: '',
    note: '',
    command: null,
    clarificationPrompt: 'Please provide a brief response (at least 3 characters).',
  };
}

async function callAiFallback(transcript, question, scale, aiFallbackUrl) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

  try {
    const response = await fetch(aiFallbackUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'clarify',
        questionText: question?.text || '',
        questionType: question?.type || 'likert_5',
        scale: scale || [],
        transcript,
      }),
      signal: controller.signal,
    });

    if (!response || !response.ok) {
      return null;
    }

    const data = await response.json();
    if (!data || typeof data !== 'object') return null;

    if (data.status === 'valid' && data.value !== undefined && data.value !== null) {
      const scaleItem = findScaleItem(scale, data.value);
      return {
        status: 'valid',
        value: scaleItem ? scaleItem.value : data.value,
        label: data.label || (scaleItem ? scaleItem.label : String(data.value)),
        note: typeof data.note === 'string' ? data.note : '',
        command: null,
        clarificationPrompt: '',
      };
    }

    if (data.status === 'command' && data.command) {
      return {
        status: 'command',
        value: null,
        label: '',
        note: '',
        command: data.command,
        clarificationPrompt: '',
      };
    }

    if (data.status === 'ambiguous' && data.clarificationPrompt) {
      return {
        status: 'ambiguous',
        value: null,
        label: '',
        note: '',
        command: null,
        clarificationPrompt: data.clarificationPrompt,
      };
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function validateResponse(
  transcript,
  question = {},
  options = { scale: [], aiFallbackUrl: null }
) {
  const raw = typeof transcript === 'string' ? transcript.trim() : '';
  const questionType = question?.type || 'likert_5';
  const scale = getEffectiveScale(questionType, options?.scale);
  const aiFallbackUrl = options?.aiFallbackUrl || null;

  if (!raw) {
    return {
      status: 'ambiguous',
      value: null,
      label: '',
      note: '',
      command: null,
      clarificationPrompt: 'I did not catch that. Please repeat your answer.',
    };
  }

  // Commands first
  const command = detectCommand(raw);
  if (command) {
    return {
      status: 'command',
      value: null,
      label: '',
      note: '',
      command,
      clarificationPrompt: '',
    };
  }

  // Layer 1: Local Rules
  let localResult;
  if (questionType === 'yes_no') {
    localResult = validateYesNo(raw, scale);
  } else if (questionType === 'short_text') {
    localResult = validateShortText(raw);
  } else {
    localResult = validateLikert5(raw, scale);
  }

  if (localResult.status !== 'ambiguous' || !aiFallbackUrl) {
    return localResult;
  }

  // Layer 2: Optional AI Proxy Hook (no PII)
  const aiResult = await callAiFallback(raw, question, options?.scale || scale, aiFallbackUrl);
  return aiResult || localResult;
}
