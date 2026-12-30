/**
 * Temporary Track B stub for PDF generation.
 * Track B will replace this file on merge with the full styled checked-PDF report.
 *
 * Signature contract:
 * export async function generateCheckedPdf(surveyPayload, questionsConfig)
 * -> returns { blob, base64, filename }
 */

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export async function generateCheckedPdf(surveyPayload, questionsConfig) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const page = pdfDoc.addPage([595.28, 841.89]);
  const { height } = page.getSize();

  const title = questionsConfig?.title || 'EV Environmental Sustainability FDM Survey';
  const expertName = surveyPayload?.profile?.name || 'Anonymous Expert';
  const expertId = surveyPayload?.profile?.expertId || 'N/A';
  const org = surveyPayload?.profile?.organization || 'N/A';
  const dateStr = surveyPayload?.profile?.date || new Date().toISOString().slice(0, 10);
  const voiceCount = surveyPayload?.modeSummary?.voiceCount ?? 0;
  const manualCount = surveyPayload?.modeSummary?.manualCount ?? 0;
  const totalAnswered = Object.keys(surveyPayload?.responses || {}).length;

  let y = height - 56;
  page.drawText(title, { x: 48, y, size: 14, font: boldFont, color: rgb(0.06, 0.09, 0.16) });
  y -= 24;
  page.drawText(`Expert: ${expertName} (${expertId}) | Org: ${org} | Date: ${dateStr}`, {
    x: 48,
    y,
    size: 10,
    font,
    color: rgb(0.28, 0.33, 0.41),
  });
  y -= 18;
  page.drawText(
    `Answered: ${totalAnswered} items (Voice: ${voiceCount}, Manual Tap: ${manualCount})`,
    { x: 48, y, size: 10, font, color: rgb(0.02, 0.59, 0.41) }
  );
  y -= 24;

  const responses = surveyPayload?.responses || {};
  const entries = Object.entries(responses).slice(0, 38);
  for (const [id, entry] of entries) {
    if (y < 60) break;
    const line = `${id}: ${entry.value} (${entry.label || ''}) [${entry.mode}]`;
    page.drawText(line.slice(0, 92), { x: 48, y, size: 9, font, color: rgb(0.12, 0.16, 0.23) });
    y -= 14;
  }

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const base64 = uint8ToBase64(pdfBytes);
  const safeName = (expertName || 'expert').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  const filename = `ev_fdm_survey_${safeName}_${dateStr}.pdf`;

  return { blob, base64, filename };
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return typeof btoa === 'function' ? btoa(binary) : '';
}
