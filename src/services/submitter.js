/**
 * Temporary Track B stub for survey submission & local download.
 * Track B will replace this file on merge with Google Apps Script / Drive upload integration.
 *
 * Signature contract:
 * export async function submitSurveyBundle(payload, endpointUrl)
 * -> returns { status: 'ok', pdfUrl, folderUrl }
 * export function downloadBlobLocally(blob, filename)
 */

export async function submitSurveyBundle(payload, endpointUrl) {
  if (endpointUrl && typeof endpointUrl === 'string' && endpointUrl.trim().length > 0) {
    const response = await fetch(endpointUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`Submission failed with HTTP ${response.status}`);
    }

    const data = await response.json().catch(() => ({}));
    return {
      status: data.status || 'ok',
      pdfUrl: data.pdfUrl || '',
      folderUrl: data.folderUrl || '',
    };
  }

  // Local stub mode when no remote endpoint is configured yet
  await new Promise((resolve) => setTimeout(resolve, 450));
  return {
    status: 'ok',
    pdfUrl: '',
    folderUrl: '',
  };
}

export function downloadBlobLocally(blob, filename) {
  if (!blob || typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'survey-backup';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
