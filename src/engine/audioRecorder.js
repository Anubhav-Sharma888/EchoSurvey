/**
 * Temporary Track B stub for AudioProofRecorder.
 * Track B will replace this file on merge with full MediaRecorder chunking & compression.
 *
 * Signature contract:
 * export class AudioProofRecorder { start(); pause(); resume(); async stopAndExport(); }
 * -> stopAndExport() returns { blob, base64, mimeType }
 */

export class AudioProofRecorder {
  constructor() {
    this._mediaRecorder = null;
    this._stream = null;
    this._chunks = [];
    this._mimeType = 'audio/webm';
    this._state = 'inactive';
  }

  start() {
    if (this._state === 'recording') return;
    if (this._state === 'paused') {
      this.resume();
      return;
    }

    this._chunks = [];
    this._state = 'recording';

    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      typeof MediaRecorder !== 'undefined'
    ) {
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          if (this._state === 'inactive') {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          this._stream = stream;
          const preferred = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : MediaRecorder.isTypeSupported('audio/mp4')
              ? 'audio/mp4'
              : 'audio/webm';
          this._mimeType = preferred;
          this._mediaRecorder = new MediaRecorder(stream, { mimeType: preferred });
          this._mediaRecorder.ondataavailable = (evt) => {
            if (evt.data && evt.data.size > 0) {
              this._chunks.push(evt.data);
            }
          };
          this._mediaRecorder.start(1000);
          if (this._state === 'paused' && this._mediaRecorder.state === 'recording') {
            this._mediaRecorder.pause();
          }
        })
        .catch(() => {
          // Gracefully remain in stub mode if mic permission is denied or unavailable
        });
    }
  }

  pause() {
    if (this._state !== 'recording') return;
    this._state = 'paused';
    if (this._mediaRecorder && this._mediaRecorder.state === 'recording') {
      try {
        this._mediaRecorder.pause();
      } catch {
        // ignore
      }
    }
  }

  resume() {
    if (this._state !== 'paused') return;
    this._state = 'recording';
    if (this._mediaRecorder && this._mediaRecorder.state === 'paused') {
      try {
        this._mediaRecorder.resume();
      } catch {
        // ignore
      }
    }
  }

  async stopAndExport() {
    this._state = 'inactive';

    if (this._mediaRecorder && this._mediaRecorder.state !== 'inactive') {
      await new Promise((resolve) => {
        const mr = this._mediaRecorder;
        mr.onstop = () => resolve();
        try {
          mr.stop();
        } catch {
          resolve();
        }
      });
    }

    if (this._stream) {
      this._stream.getTracks().forEach((track) => track.stop());
      this._stream = null;
    }

    const mimeType = this._mimeType || 'audio/webm';
    const blob =
      this._chunks.length > 0
        ? new Blob(this._chunks, { type: mimeType })
        : new Blob(['stub-audio-proof'], { type: mimeType });

    const base64 = await blobToBase64(blob);
    this._chunks = [];
    this._mediaRecorder = null;

    return { blob, base64, mimeType };
  }
}

function blobToBase64(blob) {
  return new Promise((resolve) => {
    if (typeof FileReader === 'undefined') {
      resolve('');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}
