import { describe, it, expect, vi, afterEach } from 'vitest';
import { submitSurveyBundle, downloadBlobLocally } from './submitter.js';

const MOCK_BUNDLE = {
  surveyPayload: { submittedAt: '2026-12-30T17:40:00.000Z', responses: {} },
  pdf: { filename: 'test.pdf', base64: 'JVBERi0xLjc=' },
  audio: null,
};

describe('submitSurveyBundle', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves cleanly in local-only mode when endpointUrl is empty or blank', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const resEmpty = await submitSurveyBundle(MOCK_BUNDLE, '');
    expect(resEmpty).toEqual({ status: 'ok', pdfUrl: '', folderUrl: '' });

    const resBlank = await submitSurveyBundle(MOCK_BUNDLE, '   ');
    expect(resBlank).toEqual({ status: 'ok', pdfUrl: '', folderUrl: '' });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('posts with text/plain;charset=utf-8 header and wraps action: submit', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 'ok',
        pdfUrl: 'https://drive.example/pdf',
        folderUrl: 'https://drive.example/folder',
      }),
    });

    const res = await submitSurveyBundle(MOCK_BUNDLE, 'https://script.example/exec');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://script.example/exec');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('text/plain;charset=utf-8');
    expect(JSON.parse(init.body)).toEqual({ action: 'submit', ...MOCK_BUNDLE });
    expect(res).toEqual({
      status: 'ok',
      pdfUrl: 'https://drive.example/pdf',
      folderUrl: 'https://drive.example/folder',
    });
  });

  it('retries with backoff and succeeds on a subsequent attempt', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new Error('Temporary network failure'))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: 'ok', pdfUrl: 'https://drive.example/ok', folderUrl: '' }),
      });

    const res = await submitSurveyBundle(MOCK_BUNDLE, 'https://script.example/exec', {
      baseDelayMs: 1,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res.status).toBe('ok');
    expect(res.pdfUrl).toBe('https://drive.example/ok');
  });

  it('throws after exhausting all retries', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Server down'));

    await expect(
      submitSurveyBundle(MOCK_BUNDLE, 'https://script.example/exec', { baseDelayMs: 1 })
    ).rejects.toThrow(/Failed to submit survey after 3 attempts/i);

    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('downloadBlobLocally safely no-ops without DOM', () => {
    expect(() => downloadBlobLocally(new Blob(['hi']), 'test.txt')).not.toThrow();
  });
});
