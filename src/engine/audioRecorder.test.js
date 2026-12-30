import { describe, it, expect, vi, afterEach } from 'vitest';
import { AudioProofRecorder } from './audioRecorder.js';

describe('AudioProofRecorder', () => {
  const originalNavigator = globalThis.navigator;
  const originalMediaRecorder = globalThis.MediaRecorder;

  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'MediaRecorder', { value: originalMediaRecorder, configurable: true, writable: true });
    vi.restoreAllMocks();
  });

  it('degrades gracefully when MediaRecorder is unavailable', async () => {
    Object.defineProperty(globalThis, 'MediaRecorder', { value: undefined, configurable: true, writable: true });

    const recorder = new AudioProofRecorder();
    const startRes = await recorder.start();
    expect(startRes.started).toBe(false);

    const exportRes = await recorder.stopAndExport();
    expect(exportRes.blob).toBeNull();
    expect(exportRes.base64).toBe('');
  });

  it('degrades gracefully when stopAndExport() is called before start()', async () => {
    const recorder = new AudioProofRecorder();
    const res = await recorder.stopAndExport();
    expect(res).toEqual({ blob: null, base64: '', mimeType: '' });
  });

  it('degrades gracefully when microphone permission is denied', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        mediaDevices: {
          getUserMedia: vi.fn().mockRejectedValue(new Error('Permission denied')),
        },
      },
      configurable: true,
      writable: true,
    });

    class MockMediaRecorder {
      static isTypeSupported() {
        return true;
      }
    }
    Object.defineProperty(globalThis, 'MediaRecorder', { value: MockMediaRecorder, configurable: true, writable: true });

    const recorder = new AudioProofRecorder();
    const startRes = await recorder.start();
    expect(startRes.started).toBe(false);
    expect(startRes.error).toMatch(/Permission denied/i);
  });

  it('selects best supported MIME type, pauses/resumes, exports base64, and stops tracks', async () => {
    const stopTrack = vi.fn();
    const mockStream = { getTracks: () => [{ stop: stopTrack }] };

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        mediaDevices: {
          getUserMedia: vi.fn().mockResolvedValue(mockStream),
        },
      },
      configurable: true,
      writable: true,
    });

    let capturedOptions = null;
    class MockMediaRecorder {
      static isTypeSupported(mime) {
        return mime === 'audio/mp4'; // simulate iOS Safari
      }
      constructor(_stream, opts) {
        capturedOptions = opts;
        this.state = 'inactive';
        this.mimeType = opts.mimeType;
        this.ondataavailable = null;
        this.onstop = null;
      }
      start() {
        this.state = 'recording';
      }
      pause() {
        this.state = 'paused';
      }
      resume() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        if (this.ondataavailable) {
          this.ondataavailable({ data: new Blob(['mock-audio-bytes'], { type: this.mimeType }) });
        }
        if (this.onstop) {
          this.onstop();
        }
      }
    }

    Object.defineProperty(globalThis, 'MediaRecorder', { value: MockMediaRecorder, configurable: true, writable: true });

    const recorder = new AudioProofRecorder();
    const started = await recorder.start();

    expect(started.started).toBe(true);
    expect(started.mimeType).toBe('audio/mp4');
    expect(capturedOptions.audioBitsPerSecond).toBeGreaterThanOrEqual(24000);
    expect(capturedOptions.audioBitsPerSecond).toBeLessThanOrEqual(32000);

    recorder.pause();
    expect(recorder.isPaused).toBe(true);
    recorder.resume();
    expect(recorder.isPaused).toBe(false);

    const exported = await recorder.stopAndExport();
    expect(exported.mimeType).toBe('audio/mp4');
    expect(exported.blob).toBeInstanceOf(Blob);
    expect(exported.blob.size).toBeGreaterThan(0);
    expect(exported.base64.length).toBeGreaterThan(0);
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });
});
