/**
 * Compressed Audio Proof Recorder (Track B)
 *
 * Auto-detects the best supported compressed MIME type:
 *   1. audio/webm;codecs=opus
 *   2. audio/webm
 *   3. audio/mp4 (iOS Safari fallback)
 *
 * Uses low bitrate (~24–32 kbps) so a 15-minute session stays under ~3 MB.
 * Degrades gracefully when microphone access is denied, MediaRecorder is
 * unavailable, or stopAndExport() is called before start().
 */

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
];

const DEFAULT_BITRATE = 24000; // 24 kbps (~2.7 MB for 15 minutes)

function detectSupportedMimeType() {
  if (typeof globalThis.MediaRecorder === 'undefined') return '';
  if (typeof globalThis.MediaRecorder.isTypeSupported !== 'function') {
    return PREFERRED_MIME_TYPES[0];
  }
  for (const mime of PREFERRED_MIME_TYPES) {
    try {
      if (globalThis.MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore probe errors and try next MIME type
    }
  }
  return '';
}

async function blobToBase64(blob) {
  if (!blob) return '';

  // Node / modern browser path using arrayBuffer
  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(buffer).toString('base64');
    }
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  // Fallback FileReader path for older browsers
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIndex = result.indexOf(',');
        resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  }

  return '';
}

export class AudioProofRecorder {
  constructor(options = {}) {
    this.audioBitsPerSecond = options.audioBitsPerSecond || DEFAULT_BITRATE;
    this.mimeType = '';
    this.mediaRecorder = null;
    this.stream = null;
    this.chunks = [];
    this.isRecording = false;
    this.isPaused = false;
    this.lastError = null;
  }

  static getSupportedMimeType() {
    return detectSupportedMimeType();
  }

  _cleanupTracks() {
    if (this.stream && typeof this.stream.getTracks === 'function') {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup errors
        }
      }
    }
    this.stream = null;
  }

  async start() {
    this.lastError = null;
    this.chunks = [];

    if (
      typeof globalThis.navigator === 'undefined' ||
      !globalThis.navigator.mediaDevices ||
      typeof globalThis.navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof globalThis.MediaRecorder === 'undefined'
    ) {
      this.lastError = 'MediaRecorder or microphone API is unavailable in this environment.';
      return { started: false, mimeType: '', error: this.lastError };
    }

    try {
      this.stream = await globalThis.navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      this.lastError = err?.message || 'Microphone permission denied.';
      this._cleanupTracks();
      return { started: false, mimeType: '', error: this.lastError };
    }

    try {
      this.mimeType = detectSupportedMimeType();
      const recorderOptions = { audioBitsPerSecond: this.audioBitsPerSecond };
      if (this.mimeType) {
        recorderOptions.mimeType = this.mimeType;
      }

      this.mediaRecorder = new globalThis.MediaRecorder(this.stream, recorderOptions);
      if (!this.mimeType && this.mediaRecorder.mimeType) {
        this.mimeType = this.mediaRecorder.mimeType;
      }

      this.mediaRecorder.ondataavailable = (event) => {
        if (event?.data && event.data.size > 0) {
          this.chunks.push(event.data);
        }
      };

      this.mediaRecorder.start(1000);
      this.isRecording = true;
      this.isPaused = false;
      return { started: true, mimeType: this.mimeType };
    } catch (err) {
      this.lastError = err?.message || 'Failed to initialize audio recorder.';
      this._cleanupTracks();
      this.mediaRecorder = null;
      return { started: false, mimeType: '', error: this.lastError };
    }
  }

  pause() {
    if (!this.mediaRecorder) return;
    try {
      if (this.mediaRecorder.state === 'recording' && typeof this.mediaRecorder.pause === 'function') {
        this.mediaRecorder.pause();
        this.isPaused = true;
      }
    } catch {
      // Degrade gracefully
    }
  }

  resume() {
    if (!this.mediaRecorder) return;
    try {
      if (this.mediaRecorder.state === 'paused' && typeof this.mediaRecorder.resume === 'function') {
        this.mediaRecorder.resume();
        this.isPaused = false;
      }
    } catch {
      // Degrade gracefully
    }
  }

  async stopAndExport() {
    if (!this.mediaRecorder) {
      this._cleanupTracks();
      return { blob: null, base64: '', mimeType: this.mimeType || '' };
    }

    const recorder = this.mediaRecorder;
    const effectiveMimeType = this.mimeType || recorder.mimeType || 'audio/webm';

    try {
      if (recorder.state !== 'inactive') {
        await new Promise((resolve) => {
          let settled = false;
          const finish = () => {
            if (!settled) {
              settled = true;
              resolve();
            }
          };

          const prevOnStop = recorder.onstop;
          recorder.onstop = (...args) => {
            if (typeof prevOnStop === 'function') {
              try {
                prevOnStop(...args);
              } catch {
                // ignore
              }
            }
            finish();
          };

          // Safety timeout in case onstop never fires in a broken browser/env
          setTimeout(finish, 2000);

          try {
            recorder.stop();
          } catch {
            finish();
          }
        });
      }
    } catch {
      // Degrade gracefully
    } finally {
      this._cleanupTracks();
      this.mediaRecorder = null;
      this.isRecording = false;
      this.isPaused = false;
    }

    if (this.chunks.length === 0) {
      return { blob: null, base64: '', mimeType: effectiveMimeType };
    }

    try {
      const blob = new Blob(this.chunks, { type: effectiveMimeType });
      const base64 = await blobToBase64(blob);
      this.chunks = [];
      return { blob, base64, mimeType: effectiveMimeType };
    } catch {
      this.chunks = [];
      return { blob: null, base64: '', mimeType: effectiveMimeType };
    }
  }
}
