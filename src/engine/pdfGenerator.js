/**
 * Client-Side Auto-Checked PDF Generator (Track B)
 *
 * Schema-driven A4 PDF builder powered by pdf-lib. Reads all titles,
 * instructions, scale labels, sections, and items dynamically from
 * questionsConfig and populates answers/metadata from surveyPayload.
 */

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// A4 Portrait dimensions in points (72 pt = 1 in)
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 36;
const MARGIN_TOP = 46;
const MARGIN_BOTTOM = 44;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

// Palette matching the reference academic Word questionnaire
const COLORS = {
  navy: rgb(0.106, 0.212, 0.365),      // #1B365D
  teal: rgb(0.051, 0.431, 0.431),      // #0D6E6E
  rowAlt: rgb(0.933, 0.957, 0.973),    // #EEF4F8
  labelBg: rgb(0.910, 0.945, 0.965),   // #E8F1F6
  border: rgb(0.722, 0.780, 0.839),    // #B8C7D6
  text: rgb(0.122, 0.161, 0.216),      // #1F2937
  muted: rgb(0.392, 0.455, 0.545),     // #64748B
  white: rgb(1, 1, 1),
  checkFill: rgb(0.878, 0.949, 0.949), // soft teal tint for checked box
};

/**
 * Sanitize text so pdf-lib's WinAnsi StandardFonts never throw on Unicode glyphs.
 */
function safeText(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u221A|\u2713|\u2714/g, 'v')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, '');
}

function uint8ToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Word-wrap text into lines that fit inside maxWidth.
 */
function wrapText(text, font, fontSize, maxWidth) {
  const cleaned = safeText(text).replace(/\r\n/g, '\n');
  if (!cleaned.trim()) return [''];

  const paragraphs = cleaned.split('\n');
  const lines = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        // Break single ultra-long word if wider than maxWidth
        if (font.widthOfTextAtSize(words[i], fontSize) > maxWidth) {
          let chunk = '';
          for (const ch of words[i]) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = words[i];
        }
      }
    }
    lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

function drawCheckbox(page, x, y, size, checked) {
  page.drawRectangle({
    x,
    y,
    width: size,
    height: size,
    color: checked ? COLORS.checkFill : COLORS.white,
    borderColor: checked ? COLORS.teal : COLORS.navy,
    borderWidth: checked ? 1.2 : 0.9,
  });

  if (checked) {
    // Crisp vector checkmark stroke (two segments)
    page.drawLine({
      start: { x: x + size * 0.2, y: y + size * 0.48 },
      end: { x: x + size * 0.42, y: y + size * 0.22 },
      thickness: 1.6,
      color: COLORS.teal,
    });
    page.drawLine({
      start: { x: x + size * 0.42, y: y + size * 0.22 },
      end: { x: x + size * 0.82, y: y + size * 0.78 },
      thickness: 1.6,
      color: COLORS.teal,
    });
  }
}

function buildFilename(surveyPayload, questionsConfig) {
  const base = safeText(questionsConfig?.shortTitle || questionsConfig?.title || 'Survey_Response')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'Survey_Response';
  const expertId = safeText(surveyPayload?.profile?.expertId || surveyPayload?.profile?.name || 'Expert')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24) || 'Expert';
  const datePart = safeText(surveyPayload?.profile?.date || surveyPayload?.submittedAt || new Date().toISOString())
    .slice(0, 10)
    .replace(/[^0-9-]/g, '') || 'response';
  return `${base}_${expertId}_${datePart}.pdf`;
}

export async function generateCheckedPdf(surveyPayload = {}, questionsConfig = {}) {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const title = safeText(questionsConfig.title || 'Expert Questionnaire');
  const shortTitle = safeText(questionsConfig.shortTitle || title);
  const subtitle = safeText(questionsConfig.subtitle || '');
  const scaleIntro = safeText(questionsConfig.scaleIntro || '');
  const instructions = Array.isArray(questionsConfig.instructions) ? questionsConfig.instructions : [];
  const likertScale = Array.isArray(questionsConfig.scales?.likert_5) && questionsConfig.scales.likert_5.length > 0
    ? questionsConfig.scales.likert_5
    : [
        { value: 1, label: 'Not relevant', shortLabel: 'Not rel.' },
        { value: 2, label: 'Slightly relevant', shortLabel: 'Slightly' },
        { value: 3, label: 'Moderately relevant', shortLabel: 'Moderately' },
        { value: 4, label: 'Highly relevant', shortLabel: 'Highly' },
        { value: 5, label: 'Extremely relevant', shortLabel: 'Extremely' },
      ];
  const yesNoScale = Array.isArray(questionsConfig.scales?.yes_no) && questionsConfig.scales.yes_no.length > 0
    ? questionsConfig.scales.yes_no
    : [
        { value: 'yes', label: 'Yes', shortLabel: 'Yes' },
        { value: 'no', label: 'No', shortLabel: 'No' },
      ];
  const sections = Array.isArray(questionsConfig.sections) ? questionsConfig.sections : [];
  const responses = surveyPayload?.responses || {};
  const profile = surveyPayload?.profile || {};
  const consent = surveyPayload?.consent || {};
  const modeSummary = surveyPayload?.modeSummary || { voiceCount: 0, manualCount: 0 };

  let page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let cursorY = PAGE_HEIGHT - MARGIN_TOP;

  function drawRunningHeader(targetPage) {
    const label = shortTitle.toUpperCase();
    const w = fontBold.widthOfTextAtSize(label, 7.5);
    targetPage.drawText(label, {
      x: PAGE_WIDTH - MARGIN_X - w,
      y: PAGE_HEIGHT - 26,
      size: 7.5,
      font: fontBold,
      color: COLORS.teal,
    });
  }

  function addNewPage() {
    page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    cursorY = PAGE_HEIGHT - MARGIN_TOP;
    drawRunningHeader(page);
    return page;
  }

  function ensureSpace(neededHeight, onNewPage) {
    if (cursorY - neededHeight < MARGIN_BOTTOM) {
      addNewPage();
      if (typeof onNewPage === 'function') {
        onNewPage();
      }
      return true;
    }
    return false;
  }

  // Page 1 header
  drawRunningHeader(page);

  // Academic Title Block
  const kicker = 'EXPERT QUESTIONNAIRE';
  const kickerW = fontBold.widthOfTextAtSize(kicker, 18);
  page.drawText(kicker, {
    x: (PAGE_WIDTH - kickerW) / 2,
    y: cursorY - 6,
    size: 18,
    font: fontBold,
    color: COLORS.navy,
  });
  cursorY -= 26;

  const titleLines = wrapText(title, fontBold, 12.5, CONTENT_WIDTH - 20);
  for (const line of titleLines) {
    const lw = fontBold.widthOfTextAtSize(line, 12.5);
    page.drawText(line, {
      x: (PAGE_WIDTH - lw) / 2,
      y: cursorY,
      size: 12.5,
      font: fontBold,
      color: COLORS.teal,
    });
    cursorY -= 16;
  }

  if (subtitle) {
    cursorY -= 4;
    const subLines = wrapText(subtitle.toUpperCase(), fontBold, 8.5, CONTENT_WIDTH - 24);
    const bannerH = subLines.length * 12 + 8;
    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - bannerH + 6,
      width: CONTENT_WIDTH,
      height: bannerH,
      color: COLORS.navy,
    });
    let subY = cursorY - 6;
    for (const line of subLines) {
      const lw = fontBold.widthOfTextAtSize(line, 8.5);
      page.drawText(line, {
        x: (PAGE_WIDTH - lw) / 2,
        y: subY,
        size: 8.5,
        font: fontBold,
        color: COLORS.white,
      });
      subY -= 12;
    }
    cursorY -= bannerH + 10;
  } else {
    cursorY -= 8;
  }

  if (scaleIntro) {
    const introLines = wrapText(scaleIntro, fontRegular, 8.5, CONTENT_WIDTH);
    for (const line of introLines) {
      page.drawText(line, {
        x: MARGIN_X,
        y: cursorY,
        size: 8.5,
        font: fontRegular,
        color: COLORS.text,
      });
      cursorY -= 12;
    }
    cursorY -= 6;
  }

  // Section A: Respondent Information Grid
  page.drawText('A. EXPERT / RESPONDENT INFORMATION', {
    x: MARGIN_X,
    y: cursorY,
    size: 9.5,
    font: fontBold,
    color: COLORS.navy,
  });
  cursorY -= 10;

  const infoRows = [
    ['Name / Expert ID:', [profile.name, profile.expertId].filter(Boolean).join(' / ') || '-', 'Designation:', profile.designation || '-'],
    ['Organization:', profile.organization || '-', 'Area of expertise:', profile.expertise || '-'],
    ['Years of experience:', profile.experienceYears !== undefined && profile.experienceYears !== '' ? String(profile.experienceYears) : '-', 'Date:', profile.date || (surveyPayload.submittedAt ? String(surveyPayload.submittedAt).slice(0, 10) : '-')],
    ['Response mode:', `Voice: ${modeSummary.voiceCount ?? 0}  |  Manual: ${modeSummary.manualCount ?? 0}`, 'Consent:', `${consent.timestamp ? safeText(consent.timestamp).slice(0, 19).replace('T', ' ') : 'Recorded'} (Audio: ${consent.audio ? 'Yes' : 'No'})`],
  ];

  const halfW = CONTENT_WIDTH / 2;
  const labelW = 92;
  const valW = halfW - labelW;

  for (const [l1, v1, l2, v2] of infoRows) {
    const v1Lines = wrapText(v1, fontRegular, 8, valW - 10);
    const v2Lines = wrapText(v2, fontRegular, 8, valW - 10);
    const rowH = Math.max(v1Lines.length, v2Lines.length) * 10.5 + 10;

    // Left cell
    page.drawRectangle({ x: MARGIN_X, y: cursorY - rowH, width: labelW, height: rowH, color: COLORS.labelBg, borderColor: COLORS.border, borderWidth: 0.6 });
    page.drawRectangle({ x: MARGIN_X + labelW, y: cursorY - rowH, width: valW, height: rowH, color: COLORS.white, borderColor: COLORS.border, borderWidth: 0.6 });
    page.drawText(safeText(l1), { x: MARGIN_X + 6, y: cursorY - 12, size: 7.8, font: fontBold, color: COLORS.navy });
    v1Lines.forEach((line, idx) => {
      page.drawText(line, { x: MARGIN_X + labelW + 6, y: cursorY - 12 - idx * 10.5, size: 8, font: fontRegular, color: COLORS.text });
    });

    // Right cell
    const rightX = MARGIN_X + halfW;
    page.drawRectangle({ x: rightX, y: cursorY - rowH, width: labelW, height: rowH, color: COLORS.labelBg, borderColor: COLORS.border, borderWidth: 0.6 });
    page.drawRectangle({ x: rightX + labelW, y: cursorY - rowH, width: valW, height: rowH, color: COLORS.white, borderColor: COLORS.border, borderWidth: 0.6 });
    page.drawText(safeText(l2), { x: rightX + 6, y: cursorY - 12, size: 7.8, font: fontBold, color: COLORS.navy });
    v2Lines.forEach((line, idx) => {
      page.drawText(line, { x: rightX + labelW + 6, y: cursorY - 12 - idx * 10.5, size: 8, font: fontRegular, color: COLORS.text });
    });

    cursorY -= rowH;
  }

  cursorY -= 16;

  // Section B: Instructions
  if (instructions.length > 0) {
    page.drawText('B. INSTRUCTIONS FOR COMPLETING THE QUESTIONNAIRE', {
      x: MARGIN_X,
      y: cursorY,
      size: 9.5,
      font: fontBold,
      color: COLORS.navy,
    });
    cursorY -= 14;

    instructions.forEach((inst, idx) => {
      const prefix = `${idx + 1}. `;
      const wrapped = wrapText(prefix + safeText(inst), fontRegular, 8.2, CONTENT_WIDTH - 6);
      ensureSpace(wrapped.length * 11.5 + 4);
      wrapped.forEach((line) => {
        page.drawText(line, {
          x: MARGIN_X + 3,
          y: cursorY,
          size: 8.2,
          font: fontRegular,
          color: COLORS.text,
        });
        cursorY -= 11.2;
      });
      cursorY -= 2;
    });
    cursorY -= 10;
  }

  // Section C: Scale Legend
  const legendHeaderH = 22;
  const legendValH = 18;
  ensureSpace(legendHeaderH + legendValH + 26);

  page.drawText('C. SCALE LEGEND & NUMERICAL CODING', {
    x: MARGIN_X,
    y: cursorY,
    size: 9.5,
    font: fontBold,
    color: COLORS.navy,
  });
  cursorY -= 10;

  const colW = CONTENT_WIDTH / likertScale.length;
  likertScale.forEach((opt, i) => {
    const cx = MARGIN_X + i * colW;
    page.drawRectangle({ x: cx, y: cursorY - legendHeaderH, width: colW, height: legendHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
    const lbl = safeText(opt.label);
    const lw = fontBold.widthOfTextAtSize(lbl, 7.6);
    page.drawText(lbl, { x: cx + Math.max(4, (colW - lw) / 2), y: cursorY - 14, size: 7.6, font: fontBold, color: COLORS.white });

    page.drawRectangle({ x: cx, y: cursorY - legendHeaderH - legendValH, width: colW, height: legendValH, color: COLORS.white, borderColor: COLORS.border, borderWidth: 0.6 });
    const valStr = safeText(opt.value);
    const vw = fontBold.widthOfTextAtSize(valStr, 8.8);
    page.drawText(valStr, { x: cx + (colW - vw) / 2, y: cursorY - legendHeaderH - 12.5, size: 8.8, font: fontBold, color: COLORS.navy });
  });
  cursorY -= legendHeaderH + legendValH + 18;

  // Table column geometry for Likert items
  const noColW = 36;
  const textColW = 196;
  const scaleAreaW = CONTENT_WIDTH - noColW - textColW;
  const scaleColW = scaleAreaW / likertScale.length;
  const tableHeaderH = 30;

  function drawLikertTableHeader() {
    // No.
    page.drawRectangle({ x: MARGIN_X, y: cursorY - tableHeaderH, width: noColW, height: tableHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
    const noLbl = 'No.';
    page.drawText(noLbl, {
      x: MARGIN_X + (noColW - fontBold.widthOfTextAtSize(noLbl, 7.8)) / 2,
      y: cursorY - 18,
      size: 7.8,
      font: fontBold,
      color: COLORS.white,
    });

    // Item text
    page.drawRectangle({ x: MARGIN_X + noColW, y: cursorY - tableHeaderH, width: textColW, height: tableHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
    const itemLbl = 'Parameter / Item';
    page.drawText(itemLbl, {
      x: MARGIN_X + noColW + 8,
      y: cursorY - 18,
      size: 7.8,
      font: fontBold,
      color: COLORS.white,
    });

    // Scale columns
    likertScale.forEach((opt, i) => {
      const cx = MARGIN_X + noColW + textColW + i * scaleColW;
      page.drawRectangle({ x: cx, y: cursorY - tableHeaderH, width: scaleColW, height: tableHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
      const lines = wrapText(opt.label, fontBold, 7.0, scaleColW - 6).slice(0, 2);
      const startY = lines.length === 1 ? cursorY - 18 : cursorY - 12;
      lines.forEach((line, li) => {
        const lw = fontBold.widthOfTextAtSize(line, 7.0);
        page.drawText(line, {
          x: cx + Math.max(2, (scaleColW - lw) / 2),
          y: startY - li * 9.5,
          size: 7.0,
          font: fontBold,
          color: COLORS.white,
        });
      });
    });

    cursorY -= tableHeaderH;
  }

  function drawYesNoTableHeader() {
    const ynColW = scaleAreaW / yesNoScale.length;
    page.drawRectangle({ x: MARGIN_X, y: cursorY - tableHeaderH, width: noColW, height: tableHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
    page.drawText('No.', { x: MARGIN_X + (noColW - fontBold.widthOfTextAtSize('No.', 7.8)) / 2, y: cursorY - 18, size: 7.8, font: fontBold, color: COLORS.white });

    page.drawRectangle({ x: MARGIN_X + noColW, y: cursorY - tableHeaderH, width: textColW, height: tableHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
    page.drawText('Question', { x: MARGIN_X + noColW + 8, y: cursorY - 18, size: 7.8, font: fontBold, color: COLORS.white });

    yesNoScale.forEach((opt, i) => {
      const cx = MARGIN_X + noColW + textColW + i * ynColW;
      page.drawRectangle({ x: cx, y: cursorY - tableHeaderH, width: ynColW, height: tableHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
      const lbl = safeText(opt.label);
      const lw = fontBold.widthOfTextAtSize(lbl, 7.8);
      page.drawText(lbl, { x: cx + (ynColW - lw) / 2, y: cursorY - 18, size: 7.8, font: fontBold, color: COLORS.white });
    });

    cursorY -= tableHeaderH;
  }

  function drawShortTextTableHeader() {
    page.drawRectangle({ x: MARGIN_X, y: cursorY - tableHeaderH, width: noColW, height: tableHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
    page.drawText('No.', { x: MARGIN_X + (noColW - fontBold.widthOfTextAtSize('No.', 7.8)) / 2, y: cursorY - 18, size: 7.8, font: fontBold, color: COLORS.white });

    page.drawRectangle({ x: MARGIN_X + noColW, y: cursorY - tableHeaderH, width: textColW, height: tableHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
    page.drawText('Question', { x: MARGIN_X + noColW + 8, y: cursorY - 18, size: 7.8, font: fontBold, color: COLORS.white });

    page.drawRectangle({ x: MARGIN_X + noColW + textColW, y: cursorY - tableHeaderH, width: scaleAreaW, height: tableHeaderH, color: COLORS.navy, borderColor: COLORS.white, borderWidth: 0.6 });
    page.drawText('Response', { x: MARGIN_X + noColW + textColW + 8, y: cursorY - 18, size: 7.8, font: fontBold, color: COLORS.white });

    cursorY -= tableHeaderH;
  }

  // Track items that have per-item notes for the final notes section
  const itemNotes = [];

  // Render Sections
  sections.forEach((section, sIdx) => {
    const items = Array.isArray(section.items) ? section.items : [];
    if (items.length === 0) return;

    // Avoid orphan section headings: break to a new page only if there isn't room
    // for the section title, description, table header, and at least one row.
    const descLines = section.description
      ? wrapText(section.description, fontRegular, 8, CONTENT_WIDTH)
      : [];
    const minSectionHeight = 13 + descLines.length * 10.5 + 3 + tableHeaderH + 30;
    if (sIdx === 0 && cursorY < MARGIN_BOTTOM + 120) {
      addNewPage();
    } else if (cursorY - minSectionHeight < MARGIN_BOTTOM) {
      addNewPage();
    }

    const secHeading = safeText(
      section.title || `${shortTitle.toUpperCase()} | PART ${sIdx + 1} OF ${sections.length}`
    );
    page.drawText(secHeading, {
      x: MARGIN_X,
      y: cursorY,
      size: 10.5,
      font: fontBold,
      color: COLORS.navy,
    });
    cursorY -= 13;

    if (descLines.length > 0) {
      for (const line of descLines) {
        page.drawText(line, { x: MARGIN_X, y: cursorY, size: 8, font: fontRegular, color: COLORS.muted });
        cursorY -= 10.5;
      }
      cursorY -= 3;
    }

    let currentHeaderType = null;

    items.forEach((item, rIdx) => {
      const itemType = item.type || 'likert_5';
      const resp = responses[item.id] || {};
      const itemNum = safeText(item.number !== undefined ? item.number : rIdx + 1);
      const itemTextLines = wrapText(item.text || '', fontRegular, 8.0, textColW - 14);

      if (resp.note && String(resp.note).trim()) {
        itemNotes.push({
          id: safeText(item.id || itemNum),
          number: itemNum,
          text: safeText(item.text || ''),
          note: safeText(resp.note).trim(),
        });
      }

      if (itemType === 'short_text') {
        const answerLines = wrapText(resp.value || resp.label || '-', fontRegular, 8.0, scaleAreaW - 14);
        const rowH = Math.max(26, Math.max(itemTextLines.length, answerLines.length) * 10.5 + 12);
        const switchedHeader = currentHeaderType !== 'short_text';
        const broke = ensureSpace(rowH + (switchedHeader ? tableHeaderH : 0));
        if (broke || switchedHeader) {
          drawShortTextTableHeader();
          currentHeaderType = 'short_text';
        }

        const bg = rIdx % 2 === 1 ? COLORS.rowAlt : COLORS.white;
        page.drawRectangle({ x: MARGIN_X, y: cursorY - rowH, width: noColW, height: rowH, color: bg, borderColor: COLORS.border, borderWidth: 0.5 });
        page.drawRectangle({ x: MARGIN_X + noColW, y: cursorY - rowH, width: textColW, height: rowH, color: bg, borderColor: COLORS.border, borderWidth: 0.5 });
        page.drawRectangle({ x: MARGIN_X + noColW + textColW, y: cursorY - rowH, width: scaleAreaW, height: rowH, color: bg, borderColor: COLORS.border, borderWidth: 0.5 });

        page.drawText(itemNum, { x: MARGIN_X + (noColW - fontBold.widthOfTextAtSize(itemNum, 8)) / 2, y: cursorY - rowH / 2 - 2.5, size: 8, font: fontBold, color: COLORS.text });

        const itemTopY = cursorY - (rowH - itemTextLines.length * 10.5) / 2 - 8;
        itemTextLines.forEach((line, li) => {
          page.drawText(line, { x: MARGIN_X + noColW + 7, y: itemTopY - li * 10.5, size: 8, font: fontRegular, color: COLORS.text });
        });

        const ansTopY = cursorY - (rowH - answerLines.length * 10.5) / 2 - 8;
        answerLines.forEach((line, li) => {
          page.drawText(line, { x: MARGIN_X + noColW + textColW + 7, y: ansTopY - li * 10.5, size: 8, font: fontRegular, color: COLORS.text });
        });

        cursorY -= rowH;
        return;
      }

      if (itemType === 'yes_no') {
        const ynColW = scaleAreaW / yesNoScale.length;
        const rowH = Math.max(26, itemTextLines.length * 10.5 + 12);
        const switchedHeader = currentHeaderType !== 'yes_no';
        const broke = ensureSpace(rowH + (switchedHeader ? tableHeaderH : 0));
        if (broke || switchedHeader) {
          drawYesNoTableHeader();
          currentHeaderType = 'yes_no';
        }

        const bg = rIdx % 2 === 1 ? COLORS.rowAlt : COLORS.white;
        page.drawRectangle({ x: MARGIN_X, y: cursorY - rowH, width: noColW, height: rowH, color: bg, borderColor: COLORS.border, borderWidth: 0.5 });
        page.drawRectangle({ x: MARGIN_X + noColW, y: cursorY - rowH, width: textColW, height: rowH, color: bg, borderColor: COLORS.border, borderWidth: 0.5 });

        page.drawText(itemNum, { x: MARGIN_X + (noColW - fontBold.widthOfTextAtSize(itemNum, 8)) / 2, y: cursorY - rowH / 2 - 2.5, size: 8, font: fontBold, color: COLORS.text });

        const itemTopY = cursorY - (rowH - itemTextLines.length * 10.5) / 2 - 8;
        itemTextLines.forEach((line, li) => {
          page.drawText(line, { x: MARGIN_X + noColW + 7, y: itemTopY - li * 10.5, size: 8, font: fontRegular, color: COLORS.text });
        });

        yesNoScale.forEach((opt, ci) => {
          const cx = MARGIN_X + noColW + textColW + ci * ynColW;
          page.drawRectangle({ x: cx, y: cursorY - rowH, width: ynColW, height: rowH, color: bg, borderColor: COLORS.border, borderWidth: 0.5 });
          const isChecked = resp.value !== undefined && resp.value !== null && String(resp.value).toLowerCase() === String(opt.value).toLowerCase();
          const boxSize = 10.5;
          drawCheckbox(page, cx + (ynColW - boxSize) / 2, cursorY - rowH / 2 - boxSize / 2, boxSize, isChecked);
        });

        cursorY -= rowH;
        return;
      }

      // Default: likert_5 row
      const rowH = Math.max(26, itemTextLines.length * 10.5 + 12);
      const switchedHeader = currentHeaderType !== 'likert_5';
      const broke = ensureSpace(rowH + (switchedHeader ? tableHeaderH : 0));
      if (broke || switchedHeader) {
        drawLikertTableHeader();
        currentHeaderType = 'likert_5';
      }

      const bg = rIdx % 2 === 1 ? COLORS.rowAlt : COLORS.white;
      page.drawRectangle({ x: MARGIN_X, y: cursorY - rowH, width: noColW, height: rowH, color: bg, borderColor: COLORS.border, borderWidth: 0.5 });
      page.drawRectangle({ x: MARGIN_X + noColW, y: cursorY - rowH, width: textColW, height: rowH, color: bg, borderColor: COLORS.border, borderWidth: 0.5 });

      page.drawText(itemNum, {
        x: MARGIN_X + (noColW - fontBold.widthOfTextAtSize(itemNum, 8)) / 2,
        y: cursorY - rowH / 2 - 2.5,
        size: 8,
        font: fontBold,
        color: COLORS.text,
      });

      const itemTopY = cursorY - (rowH - itemTextLines.length * 10.5) / 2 - 8;
      itemTextLines.forEach((line, li) => {
        page.drawText(line, {
          x: MARGIN_X + noColW + 7,
          y: itemTopY - li * 10.5,
          size: 8,
          font: fontRegular,
          color: COLORS.text,
        });
      });

      likertScale.forEach((opt, ci) => {
        const cx = MARGIN_X + noColW + textColW + ci * scaleColW;
        page.drawRectangle({ x: cx, y: cursorY - rowH, width: scaleColW, height: rowH, color: bg, borderColor: COLORS.border, borderWidth: 0.5 });
        const isChecked = resp.value !== undefined && resp.value !== null && String(resp.value) === String(opt.value);
        const boxSize = 10.5;
        drawCheckbox(page, cx + (scaleColW - boxSize) / 2, cursorY - rowH / 2 - boxSize / 2, boxSize, isChecked);
      });

      cursorY -= rowH;
    });

    cursorY -= 16;
  });

  // Final Section: Additional Comments & Per-Item Notes
  ensureSpace(90);
  page.drawText('ADDITIONAL COMMENTS / SUGGESTED CHANGES (OPTIONAL)', {
    x: MARGIN_X,
    y: cursorY,
    size: 9.5,
    font: fontBold,
    color: COLORS.navy,
  });
  cursorY -= 10;

  const commentsText = safeText(surveyPayload?.additionalComments || '').trim() || 'No additional comments provided.';
  const commentLines = wrapText(commentsText, fontRegular, 8.5, CONTENT_WIDTH - 16);
  const commentBoxH = Math.max(44, commentLines.length * 12 + 16);
  ensureSpace(commentBoxH + 10);

  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY - commentBoxH,
    width: CONTENT_WIDTH,
    height: commentBoxH,
    color: COLORS.white,
    borderColor: COLORS.border,
    borderWidth: 0.8,
  });
  commentLines.forEach((line, i) => {
    page.drawText(line, {
      x: MARGIN_X + 8,
      y: cursorY - 14 - i * 12,
      size: 8.5,
      font: fontRegular,
      color: COLORS.text,
    });
  });
  cursorY -= commentBoxH + 18;

  if (itemNotes.length > 0) {
    ensureSpace(36);
    page.drawText('PER-ITEM RESPONDENT NOTES', {
      x: MARGIN_X,
      y: cursorY,
      size: 9.5,
      font: fontBold,
      color: COLORS.navy,
    });
    cursorY -= 12;

    for (const entry of itemNotes) {
      const noteText = `[${entry.id}] ${entry.note}`;
      const nLines = wrapText(noteText, fontRegular, 8.0, CONTENT_WIDTH - 14);
      const blockH = nLines.length * 11 + 8;
      ensureSpace(blockH + 4);
      page.drawRectangle({
        x: MARGIN_X,
        y: cursorY - blockH,
        width: CONTENT_WIDTH,
        height: blockH,
        color: COLORS.rowAlt,
        borderColor: COLORS.border,
        borderWidth: 0.5,
      });
      nLines.forEach((line, i) => {
        page.drawText(line, {
          x: MARGIN_X + 7,
          y: cursorY - 11.5 - i * 11,
          size: 8.0,
          font: fontRegular,
          color: COLORS.text,
        });
      });
      cursorY -= blockH + 4;
    }
  }

  // Pass 2: Footers with "Page X of Y" on EVERY page
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    const footerText = `${shortTitle}  |  Page ${idx + 1} of ${totalPages}`;
    const fw = fontRegular.widthOfTextAtSize(footerText, 7.5);
    p.drawText(footerText, {
      x: (PAGE_WIDTH - fw) / 2,
      y: 22,
      size: 7.5,
      font: fontRegular,
      color: COLORS.muted,
    });
  });

  const pdfBytes = await pdfDoc.save();
  const filename = buildFilename(surveyPayload, questionsConfig);
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const base64 = uint8ToBase64(pdfBytes);

  return { blob, base64, filename };
}
