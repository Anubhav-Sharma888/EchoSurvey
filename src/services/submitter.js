/**
 * Survey Submitter & Local Backup Service (Track B)
 *
 * Posts the complete survey bundle (surveyPayload + PDF + optional audio) to
 * the configured endpoint using Content-Type: text/plain;charset=utf-8 to avoid
 * CORS preflight requests on Google Apps Script web apps.
 *
 * Includes 2 automatic retries with exponential backoff and request timeout.
 * Resolves cleanly in local-only mode when endpointUrl is empty/blank.
 */

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 500;
const DEFAULT_TIMEOUT_MS = 30000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function submitSurveyBundle(payloadWithFiles, endpointUrl, options = {}) {
  const trimmedUrl = typeof endpointUrl === 'string' ? endpointUrl.trim() : '';

  // Local-only / offline fallback when no endpoint is configured
  if (!trimmedUrl) {
    return { status: 'ok', pdfUrl: '', folderUrl: '' };
  }

  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const body = JSON.stringify({
    action: 'submit',
    ...payloadWithFiles,
  });

  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(trimmedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body,
        signal: controller.signal,
      });

      if (!response || !response.ok) {
        throw new Error(`HTTP ${response?.status ?? 'unknown'} error submitting survey.`);
      }

      const data = await response.json();
      if (data && data.status === 'error') {
        throw new Error(data.message || 'Server returned an error status.');
      }

      return {
        status: 'ok',
        pdfUrl: data?.pdfUrl || '',
        folderUrl: data?.folderUrl || '',
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        const delay = baseDelayMs * Math.pow(2, attempt);
        await sleep(delay);
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw new Error(
    `Failed to submit survey after ${maxRetries + 1} attempts: ${lastError?.message || 'Unknown error'}`
  );
}

export function downloadBlobLocally(blob, filename = 'survey-response.pdf') {
  if (!blob) return;
  if (typeof URL === 'undefined' || typeof document === 'undefined') return;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';

  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }, 10000);
  }
}
