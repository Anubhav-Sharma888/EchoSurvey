/**
 * Universal PDF, Word (.docx), Text & JSON Questionnaire Parser
 *
 * Converts uploaded PDF or Word (.docx) questionnaires into EchoSurvey's
 * standard `questionsConfig` schema so the UI, VoiceController, Validator,
 * and PDF Generator adapt automatically to any survey.
 */

const DEFAULT_LIKERT_5 = [
  { value: 1, label: 'Not relevant', shortLabel: '1' },
  { value: 2, label: 'Slightly relevant', shortLabel: '2' },
  { value: 3, label: 'Moderately relevant', shortLabel: '3' },
  { value: 4, label: 'Highly relevant', shortLabel: '4' },
  { value: 5, label: 'Extremely relevant', shortLabel: '5' },
];

const DEFAULT_YES_NO = [
  { value: 'yes', label: 'Yes', shortLabel: 'Yes' },
  { value: 'no', label: 'No', shortLabel: 'No' },
];

const KNOWN_SCALES = [
  {
    match: /not\s+relevant.*slightly\s+relevant.*moderately\s+relevant/i,
    scale: [
      { value: 1, label: 'Not relevant', shortLabel: '1' },
      { value: 2, label: 'Slightly relevant', shortLabel: '2' },
      { value: 3, label: 'Moderately relevant', shortLabel: '3' },
      { value: 4, label: 'Highly relevant', shortLabel: '4' },
      { value: 5, label: 'Extremely relevant', shortLabel: '5' },
    ],
  },
  {
    match: /strongly\s+disagree.*disagree.*agree.*strongly\s+agree/i,
    scale: [
      { value: 1, label: 'Strongly Disagree', shortLabel: '1' },
      { value: 2, label: 'Disagree', shortLabel: '2' },
      { value: 3, label: 'Neutral', shortLabel: '3' },
      { value: 4, label: 'Agree', shortLabel: '4' },
      { value: 5, label: 'Strongly Agree', shortLabel: '5' },
    ],
  },
  {
    match: /very\s+low.*low.*moderate.*high.*very\s+high/i,
    scale: [
      { value: 1, label: 'Very Low', shortLabel: '1' },
      { value: 2, label: 'Low', shortLabel: '2' },
      { value: 3, label: 'Moderate', shortLabel: '3' },
      { value: 4, label: 'High', shortLabel: '4' },
      { value: 5, label: 'Very High', shortLabel: '5' },
    ],
  },
  {
    match: /not\s+important.*slightly\s+important.*very\s+important/i,
    scale: [
      { value: 1, label: 'Not Important', shortLabel: '1' },
      { value: 2, label: 'Slightly Important', shortLabel: '2' },
      { value: 3, label: 'Moderately Important', shortLabel: '3' },
      { value: 4, label: 'Very Important', shortLabel: '4' },
      { value: 5, label: 'Extremely Important', shortLabel: '5' },
    ],
  },
  {
    match: /never.*rarely.*sometimes.*often.*always/i,
    scale: [
      { value: 1, label: 'Never', shortLabel: '1' },
      { value: 2, label: 'Rarely', shortLabel: '2' },
      { value: 3, label: 'Sometimes', shortLabel: '3' },
      { value: 4, label: 'Often', shortLabel: '4' },
      { value: 5, label: 'Always', shortLabel: '5' },
    ],
  },
];

// Lines that look like instructions, boilerplate, or respondent profile fields rather than survey items
const IGNORE_LINE_PATTERNS = [
  /^please\s+(assess|click|consider|evaluate|answer|mark|select|provide)/i,
  /^click\s+one\s+(square\s+)?box/i,
  /^name\s*\/?\s*expert\s*id/i,
  /^designation\b/i,
  /^organization\b/i,
  /^area\s+of\s+expertise\b/i,
  /^years\s+of\s+experience\b/i,
  /^date\s*:/i,
  /^fdm\s+coding\s+note/i,
  /^dear\s+expert/i,
  /^page\s+\d+/i,
  /^no\.?\s+(environmental|parameter|item|question)/i,
];

/**
 * Main entry point for browser File objects (.pdf, .docx, .json, .txt).
 */
export async function parseQuestionnaireFile(file) {
  if (!file) {
    throw new Error('No file selected.');
  }

  const name = file.name || 'Imported_Survey';
  const lower = name.toLowerCase();

  if (lower.endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
      throw new Error('Invalid EchoSurvey JSON file: missing sections array.');
    }
    return parsed;
  }

  if (lower.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const mammoth = await import('mammoth');
    const htmlResult = await mammoth.convertToHtml({ arrayBuffer });
    const rawResult = await mammoth.extractRawText({ arrayBuffer });
    return parseDocxContent(htmlResult.value || '', rawResult.value || '', { fileName: name });
  }

  if (lower.endsWith('.pdf')) {
    const arrayBuffer = await file.arrayBuffer();
    const lines = await extractPdfLines(arrayBuffer);
    return parseQuestionnaireText(lines.join('\n'), { fileName: name });
  }

  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    const text = await file.text();
    return parseQuestionnaireText(text, { fileName: name });
  }

  throw new Error('Unsupported file format. Please upload a .pdf, .docx, .txt, or .json file.');
}

async function extractPdfLines(arrayBuffer) {
  const pdfjsLib = await import('pdfjs-dist');
  if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
  }

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const allLines = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    // Group items into visual rows using Y coordinate buckets (within 4px)
    const rowsMap = new Map();
    for (const item of content.items) {
      const str = String(item.str || '').trim();
      if (!str) continue;
      const x = item.transform?.[4] ?? 0;
      const y = Math.round((item.transform?.[5] ?? 0) / 4) * 4;
      if (!rowsMap.has(y)) rowsMap.set(y, []);
      rowsMap.get(y).push({ x, str });
    }

    // Sort rows top-to-bottom (higher Y first in PDF coordinates)
    const sortedYs = Array.from(rowsMap.keys()).sort((a, b) => b - a);
    for (const y of sortedYs) {
      const rowItems = rowsMap.get(y).sort((a, b) => a.x - b.x);
      const lineText = rowItems
        .map((r) => r.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (lineText) {
        allLines.push(lineText);
      }
    }
  }

  return allLines;
}

/**
 * Parses Word (.docx) HTML + raw text, prioritizing structured HTML tables.
 */
export function parseDocxContent(html, rawText, { fileName = 'Imported Survey' } = {}) {
  const detectedScale = detectScaleFromText(`${rawText}\n${stripTags(html)}`);
  const title = detectTitle(rawText, fileName);

  // Try extracting numbered rows from HTML <table> elements first
  const tableItems = extractItemsFromHtmlTables(html);

  if (tableItems.length >= 2) {
    return buildConfigFromFlatItems({
      title,
      scale: detectedScale,
      rawItems: tableItems,
      hasComments: /additional\s+comments|suggested\s+changes|remarks/i.test(rawText),
    });
  }

  // Fallback to general line-based parser
  return parseQuestionnaireText(rawText || stripTags(html), { fileName });
}

function extractItemsFromHtmlTables(html) {
  if (!html) return [];
  const items = [];
  const seenNumbers = new Set();

  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  const cellRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;

  let rowMatch;
  while ((rowMatch = rowRegex.exec(html)) !== null) {
    const cells = [];
    let cellMatch;
    cellRegex.lastIndex = 0;
    while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
      const clean = decodeEntities(stripTags(cellMatch[1])).replace(/\s+/g, ' ').trim();
      cells.push(clean);
    }

    if (cells.length < 2) continue;

    // Pattern: [ "1" or "ENV01" or "Q1", "Total energy consumption per unit", ...checkboxes ]
    const firstCell = cells[0];
    const secondCell = cells[1];
    const numMatch = firstCell.match(/^(?:(?:ENV|Q|ITEM|P)\s*[-_]?\s*)?(\d{1,3})\.?$/i);

    if (numMatch && secondCell && secondCell.length >= 3 && !isIgnoredLine(secondCell)) {
      const num = parseInt(numMatch[1], 10);
      if (num > 0 && !seenNumbers.has(num)) {
        seenNumbers.add(num);
        const explicitId = /^[A-Za-z]+\d+$/i.test(firstCell) ? firstCell.toUpperCase() : null;
        const isYesNo = /\b(yes\s*\/\s*no|true\s*\/\s*false)\b/i.test(secondCell);
        items.push({
          id: explicitId || `Q${String(num).padStart(2, '0')}`,
          number: num,
          text: secondCell.replace(/[☐□✓✔]/g, '').trim(),
          type: isYesNo ? 'yes_no' : 'likert_5',
          required: true,
        });
      }
    }
  }

  return items;
}

/**
 * Pure text parser for PDF-extracted lines, plain text, or Markdown questionnaires.
 */
export function parseQuestionnaireText(rawText, { fileName = 'Imported Survey' } = {}) {
  const text = String(rawText || '').replace(/\r\n/g, '\n');
  const lines = text
    .split('\n')
    .map((l) => l.replace(/[☐□✓✔■▪]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const title = detectTitle(text, fileName);
  const detectedScale = detectScaleFromText(text);

  const rawItems = [];
  const seenNumbers = new Set();
  let currentSectionTitle = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Check for explicit section header like "Section 1 — Energy" or "Part 2 of 3"
    const secMatch = line.match(/^(?:section|part|domain|category)\s+(\d+)\s*[:—–-]\s*(.+)$/i);
    if (secMatch) {
      currentSectionTitle = secMatch[2].trim();
      continue;
    }

    if (isIgnoredLine(line)) continue;

    // Match numbered item: "1 Total energy consumption per unit" or "ENV01. Renewable energy share" or "12) Water intensity"
    const itemMatch = line.match(
      /^(?:([A-Za-z]{2,5}\d{1,3})|(\d{1,3}))\s*[.):—–-]?\s+(.+)$/
    );

    if (!itemMatch) continue;

    const explicitId = itemMatch[1] ? itemMatch[1].toUpperCase() : null;
    const num = explicitId
      ? parseInt(explicitId.replace(/\D+/g, ''), 10)
      : parseInt(itemMatch[2], 10);
    let itemText = itemMatch[3].trim();

    // Strip trailing scale labels if PDF merged header/checkbox text onto the line
    itemText = itemText
      .replace(
        /\b(not relevant|slightly relevant|moderately relevant|highly relevant|extremely relevant)\b/gi,
        ''
      )
      .replace(/\s+/g, ' ')
      .trim();

    if (!itemText || itemText.length < 3 || isIgnoredLine(itemText)) continue;
    // Skip numbered instructions like "1. Please assess each parameter..."
    if (/^please\s+/i.test(itemText) || /microsoft\s+word/i.test(itemText)) continue;
    // Skip scale coding lines like "1 2 3 4 5"
    if (/^[\d\s]+$/.test(itemText)) continue;

    if (num > 0 && num <= 200 && !seenNumbers.has(num)) {
      seenNumbers.add(num);
      const isYesNo = /\(yes\s*\/\s*no\)|\byes\s+or\s+no\b/i.test(itemText);
      rawItems.push({
        id: explicitId || `Q${String(num).padStart(2, '0')}`,
        number: num,
        text: itemText,
        type: isYesNo ? 'yes_no' : 'likert_5',
        required: true,
        sectionTitle: currentSectionTitle,
      });
    }
  }

  if (rawItems.length === 0) {
    throw new Error(
      'Could not detect numbered questionnaire items in this file. Make sure questions are numbered (e.g., 1. Question text) or formatted in a table.'
    );
  }

  return buildConfigFromFlatItems({
    title,
    scale: detectedScale,
    rawItems,
    hasComments: /additional\s+comments|suggested\s+changes|remarks|feedback/i.test(text),
  });
}

function buildConfigFromFlatItems({ title, scale, rawItems, hasComments }) {
  const sections = [];
  const hasExplicitSections = rawItems.some((item) => Boolean(item.sectionTitle));

  if (hasExplicitSections) {
    const groupMap = new Map();
    for (const item of rawItems) {
      const secName = item.sectionTitle || 'General Parameters';
      if (!groupMap.has(secName)) groupMap.set(secName, []);
      const { sectionTitle: _unused, ...cleanItem } = item;
      groupMap.get(secName).push(cleanItem);
    }

    let secNum = 1;
    for (const [secTitle, items] of groupMap.entries()) {
      sections.push({
        id: `sec_${secNum}`,
        number: secNum,
        title: secTitle,
        description: `${items.length} questionnaire item${items.length > 1 ? 's' : ''}`,
        items,
      });
      secNum += 1;
    }
  } else {
    // Auto-chunk into balanced groups of 10 items for clean mobile progress tracking
    const chunkSize = rawItems.length > 12 ? 10 : rawItems.length;
    for (let i = 0; i < rawItems.length; i += chunkSize) {
      const chunk = rawItems.slice(i, i + chunkSize).map(({ sectionTitle: _u, ...rest }) => rest);
      const secNum = sections.length + 1;
      const startN = chunk[0].number;
      const endN = chunk[chunk.length - 1].number;
      sections.push({
        id: `sec_${secNum}`,
        number: secNum,
        title: chunkSize === rawItems.length ? 'Survey Questions' : `Items ${startN}–${endN}`,
        description: `Parameters ${startN} to ${endN}`,
        items: chunk,
      });
    }
  }

  // Append optional additional comments section
  if (hasComments || true) {
    const nextNum = rawItems.length + 1;
    sections.push({
      id: 'sec_comments',
      number: sections.length + 1,
      title: 'Additional Remarks',
      description: 'Optional qualitative observations or suggested changes.',
      items: [
        {
          id: 'additional_comments',
          number: nextNum,
          text: 'Additional comments / suggested changes (optional)',
          type: 'short_text',
          required: false,
          placeholder: 'Share any additional comments or suggestions...',
        },
      ],
    });
  }

  const scaleSummary = scale.map((s) => `${s.value} is ${s.label}`).join(', ');
  const shortTitle = title.length > 34 ? `${title.slice(0, 31).trim()}…` : title;

  return {
    title,
    shortTitle,
    subtitle: `Imported Questionnaire · ${rawItems.length} Items`,
    version: '1.0.0-imported',
    instructions: [
      `Please evaluate all ${rawItems.length} items using the ${scale.length}-point scale.`,
      'You can answer hands-free by voice or tap any option directly at any time.',
    ],
    scaleIntro: `Welcome to ${title}. Rate each item from 1 to ${scale.length}, where ${scaleSummary}. After each question, wait for the beep, then speak your rating. I will confirm what I selected. If I record the wrong answer, just say wrong or go back on the next question to change it.`,
    scales: {
      likert_5: scale,
      yes_no: DEFAULT_YES_NO,
    },
    sections,
  };
}

function detectScaleFromText(text) {
  const normalized = String(text || '').replace(/\s+/g, ' ');
  for (const preset of KNOWN_SCALES) {
    if (preset.match.test(normalized)) {
      return preset.scale;
    }
  }
  return DEFAULT_LIKERT_5;
}

function detectTitle(text, fileName) {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 6 && l.length <= 120);

  for (const line of lines.slice(0, 8)) {
    if (/^expert\s+questionnaire$/i.test(line)) continue;
    if (/^page\s+\d+/i.test(line)) continue;
    if (/^dear\s+/i.test(line)) continue;
    if (/\b(assessment|survey|questionnaire|evaluation|study|parameters)\b/i.test(line)) {
      return line.replace(/\s+/g, ' ');
    }
  }

  return String(fileName || 'Imported Questionnaire')
    .replace(/\.(pdf|docx|txt|md|json)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function isIgnoredLine(line) {
  return IGNORE_LINE_PATTERNS.some((p) => p.test(line));
}

function stripTags(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ');
}

function decodeEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}
