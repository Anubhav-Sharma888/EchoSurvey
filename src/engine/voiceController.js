import { validateResponse } from './validator.js';

export const VOICE_STATES = {
  MANUAL_IDLE: 'MANUAL_IDLE',
  SPEAKING_QUESTION: 'SPEAKING_QUESTION',
  LISTENING: 'LISTENING',
  VALIDATING: 'VALIDATING',
  CLARIFYING: 'CLARIFYING',
  PAUSED: 'PAUSED',
};

const MAX_CLARIFY_RETRIES = 2;
const POST_TTS_REVERB_GUARD_MS = 100;
const LISTEN_WINDOW_MS = 12000;
const FAST_COMMIT_DEBOUNCE_MS = 180;
const AUDIO_START_FALLBACK_MS = 400;

const DEFAULT_GEMINI_AUDIO_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL
    ? `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/transcribe-answer`
    : 'https://blardlmbwrticuqtfuxp.supabase.co/functions/v1/transcribe-answer');

const DEFAULT_SUPABASE_KEY =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY) ||
  'sb_publishable_4xUWgXELyeQQfHVLJm8_xA_4rdHnCwT';

export function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isMediaRecorderSupported() {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function isSpeechRecognitionSupported() {
  // Voice works in ANY browser with MediaRecorder (Gemini Audio) OR Web Speech API
  return isMediaRecorderSupported() || Boolean(getSpeechRecognitionCtor());
}

export function isSpeechSynthesisSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function getDefaultLang() {
  return 'en-US';
}

function detectRecorderMimeType() {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore
    }
  }
  return 'audio/webm';
}

async function blobToBase64(blob) {
  if (!blob) return '';
  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return typeof btoa === 'function' ? btoa(binary) : '';
  }
  return '';
}

// Singleton Web Audio API context reused across the session (never re-instantiated per question)
let _sharedAudioCtx = null;

function getSharedAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!_sharedAudioCtx || _sharedAudioCtx.state === 'closed') {
    _sharedAudioCtx = new AudioCtx();
  }
  return _sharedAudioCtx;
}

/**
 * Resume the singleton AudioContext synchronously inside a user gesture so
 * subsequent post-TTS beeps are never blocked by browser autoplay policies.
 */
export function warmUpAudioContext() {
  try {
    const ctx = getSharedAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume?.().catch?.(() => {});
    }
  } catch {
    // ignore
  }
}

/**
 * Singleton Web Audio API Ready Beep:
 * - Reuses a single AudioContext (resumed on user gesture)
 * - 880 Hz sine tone, 120ms duration, 10ms fade-in and 10ms fade-out gain envelope
 * - Resolves cleanly when the 120ms beep completes
 */
export function playReadyBeep() {
  return new Promise((resolve) => {
    const ctx = getSharedAudioContext();
    if (!ctx) {
      resolve();
      return;
    }

    const triggerTone = () => {
      try {
        const now = ctx.currentTime;
        const durationSec = 0.12; // 120ms
        const fadeSec = 0.01; // 10ms fade-in / fade-out
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + fadeSec);
        gain.gain.setValueAtTime(0.14, now + durationSec - fadeSec);
        gain.gain.linearRampToValueAtTime(0.0001, now + durationSec);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + durationSec + 0.005);

        setTimeout(resolve, 125);
      } catch {
        resolve();
      }
    };

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().then(triggerTone).catch(triggerTone);
    } else {
      triggerTone();
    }
  });
}

export class VoiceController {
  constructor({
    questionsConfig,
    audioRecorder = null,
    audioConsent = false,
    aiFallbackUrl = null,
    geminiAudioUrl = DEFAULT_GEMINI_AUDIO_URL,
    beepFn = playReadyBeep,
    lang = getDefaultLang(),
    onStateChange = () => {},
    onTranscript = () => {},
    onAnswer = () => {},
    onCommand = () => {},
    onNotice = () => {},
    onComplete = () => {},
  } = {}) {
    this.questionsConfig = questionsConfig;
    this.audioRecorder = audioRecorder;
    this.audioConsent = audioConsent;
    this.aiFallbackUrl = aiFallbackUrl;
    this.geminiAudioUrl = geminiAudioUrl;
    this._beepFn = beepFn;

    this.onStateChange = onStateChange;
    this.onTranscript = onTranscript;
    this.onAnswer = onAnswer;
    this.onCommand = onCommand;
    this.onNotice = onNotice;
    this.onComplete = onComplete;

    this.state = VOICE_STATES.MANUAL_IDLE;
    this._sessionGenId = 0;
    this._recognition = null;
    this._activeVadStop = null;
    this._sessionMicStream = null;
    this._delayTimer = null;
    this._listenTimeoutTimer = null;
    this._commitDebounceTimer = null;
    this._audioStartFallbackTimer = null;
    this._wakeLock = null;
    this._introSpoken = false;
    this._announcedSections = new Set();
    this._lastAnnouncedPattern = null;
    this._clarifyRetries = 0;
    this._currentItem = null;
    this._currentSection = null;
    this._currentUtterance = null;
    this._lang = lang;
    // Prefer Gemini Audio (works in every browser & noisy environments); auto-falls back if unconfigured
    this._geminiAvailable = Boolean(geminiAudioUrl) && isMediaRecorderSupported();
  }

  setAudioConsent(enabled) {
    this.audioConsent = Boolean(enabled);
  }

  setAudioRecorder(recorder) {
    this.audioRecorder = recorder;
  }

  setLanguage(lang) {
    if (lang) this._lang = lang;
  }

  getLanguage() {
    return this._lang;
  }

  getState() {
    return this.state;
  }

  isActive() {
    return (
      this.state === VOICE_STATES.SPEAKING_QUESTION ||
      this.state === VOICE_STATES.LISTENING ||
      this.state === VOICE_STATES.VALIDATING ||
      this.state === VOICE_STATES.CLARIFYING
    );
  }

  _setState(nextState) {
    if (this.state !== nextState) {
      this.state = nextState;
      this.onStateChange(nextState);
    }
  }

  async _acquireWakeLock() {
    if (
      typeof navigator === 'undefined' ||
      !('wakeLock' in navigator) ||
      this._wakeLock
    ) {
      return;
    }
    try {
      this._wakeLock = await navigator.wakeLock.request('screen');
      this._wakeLock.addEventListener?.('release', () => {
        this._wakeLock = null;
      });
    } catch {
      // Wake lock is optional
    }
  }

  async _releaseWakeLock() {
    if (!this._wakeLock) return;
    try {
      await this._wakeLock.release();
    } catch {
      // ignore
    } finally {
      this._wakeLock = null;
    }
  }

  _clearTimers() {
    if (this._delayTimer) {
      clearTimeout(this._delayTimer);
      this._delayTimer = null;
    }
    if (this._listenTimeoutTimer) {
      clearTimeout(this._listenTimeoutTimer);
      this._listenTimeoutTimer = null;
    }
    if (this._commitDebounceTimer) {
      clearTimeout(this._commitDebounceTimer);
      this._commitDebounceTimer = null;
    }
    if (this._audioStartFallbackTimer) {
      clearTimeout(this._audioStartFallbackTimer);
      this._audioStartFallbackTimer = null;
    }
  }

  _hasLiveSessionMicStream() {
    if (!this._sessionMicStream) return false;
    const tracks = this._sessionMicStream.getAudioTracks?.() || [];
    return tracks.some((t) => t.readyState === 'live');
  }

  async _ensureSessionMicStream(genId) {
    if (this._hasLiveSessionMicStream()) {
      return this._sessionMicStream;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return null;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (genId !== this._sessionGenId) {
      stream.getTracks().forEach((t) => t.stop());
      return null;
    }
    this._sessionMicStream = stream;
    return stream;
  }

  _releaseSessionMicStream() {
    if (!this._sessionMicStream) return;
    const stream = this._sessionMicStream;
    this._sessionMicStream = null;
    try {
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
  }

  _abortRecognition() {
    if (this._activeVadStop) {
      const stopFn = this._activeVadStop;
      this._activeVadStop = null;
      try {
        stopFn();
      } catch {
        // ignore
      }
    }
    if (this._recognition) {
      const rec = this._recognition;
      this._recognition = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
    }
  }

  _cancelSpeech() {
    this._currentUtterance = null;
    if (isSpeechSynthesisSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Instant Tap Interrupt:
   * Immediately stops TTS, aborts STT/VAD mic, pauses AudioProofRecorder,
   * releases wake lock, and sets state to MANUAL_IDLE.
   */
  interruptToManual() {
    this._sessionGenId += 1;
    this._clearTimers();
    this._cancelSpeech();
    this._abortRecognition();
    this._releaseSessionMicStream();
    if (this.audioRecorder) {
      try {
        this.audioRecorder.pause();
      } catch {
        // ignore
      }
    }
    this._releaseWakeLock();
    this.onTranscript({ interim: '', final: '' });
    this._setState(VOICE_STATES.MANUAL_IDLE);
  }

  pause() {
    this._sessionGenId += 1;
    this._clearTimers();
    this._cancelSpeech();
    this._abortRecognition();
    this._releaseSessionMicStream();
    if (this.audioRecorder) {
      try {
        this.audioRecorder.pause();
      } catch {
        // ignore
      }
    }
    this._releaseWakeLock();
    this._setState(VOICE_STATES.PAUSED);
  }

  destroy() {
    this.interruptToManual();
  }

  /**
   * Start or resume hands-free voice survey on a specific item & section.
   */
  async startItem(item, section, { skipIntro = false } = {}) {
    if (!item) {
      this.interruptToManual();
      this.onComplete();
      return;
    }

    if (!isSpeechRecognitionSupported()) {
      this.onNotice({
        type: 'warning',
        message: 'Voice input is not supported in this browser. Please use tap mode.',
      });
      this._setState(VOICE_STATES.MANUAL_IDLE);
      return;
    }

    warmUpAudioContext();
    const genId = ++this._sessionGenId;
    this._clearTimers();
    this._cancelSpeech();
    this._abortRecognition();

    this._currentItem = item;
    this._currentSection = section;
    this._clarifyRetries = 0;

    // Pre-warm reusable MediaStream during TTS so MediaRecorder launches in <20ms post-beep
    if (this._geminiAvailable && isMediaRecorderSupported() && !this._hasLiveSessionMicStream()) {
      this._ensureSessionMicStream(genId).catch(() => {});
    }

    await this._acquireWakeLock();
    if (genId !== this._sessionGenId) return;

    this._setState(VOICE_STATES.SPEAKING_QUESTION);
    this.onTranscript({ interim: '', final: '' });

    const utterances = [];

    if (!skipIntro && !this._introSpoken && this.questionsConfig?.scaleIntro) {
      utterances.push(this.questionsConfig.scaleIntro);
      this._introSpoken = true;
      // Intro already explained the initial likert_5 scale options
      this._lastAnnouncedPattern = item.type === 'likert_5' ? this._getPatternKey(item) : null;
    }

    if (section && !this._announcedSections.has(section.id)) {
      utterances.push(`Section ${section.number}: ${section.title}.`);
      this._announcedSections.add(section.id);
    }

    // Only announce the answer pattern when it first appears or CHANGES from the previous question
    const patternKey = this._getPatternKey(item);
    if (patternKey !== this._lastAnnouncedPattern) {
      const patternAnnouncement = this._buildPatternAnnouncement(item);
      if (patternAnnouncement) {
        utterances.push(patternAnnouncement);
      }
      this._lastAnnouncedPattern = patternKey;
    }

    utterances.push(this._buildItemPrompt(item));

    const spokeOk = await this._speakSequence(utterances, genId);
    if (!spokeOk || genId !== this._sessionGenId) return;

    await this._waitAndListen(genId);
  }

  repeatCurrent() {
    if (!this._currentItem) return;
    this.startItem(this._currentItem, this._currentSection, { skipIntro: true });
  }

  /**
   * Direct Tap & Speak: plays ready beep and immediately opens the mic (no TTS before it).
   */
  async listenNow(item, section) {
    if (!item) return;
    if (!isSpeechRecognitionSupported()) {
      this.onNotice({
        type: 'warning',
        message: 'Voice input is not supported in this browser. Please use tap mode.',
      });
      return;
    }

    warmUpAudioContext();
    const genId = ++this._sessionGenId;
    this._clearTimers();
    this._cancelSpeech();
    this._abortRecognition();

    this._currentItem = item;
    this._currentSection = section;
    this._clarifyRetries = 0;

    if (this._geminiAvailable && isMediaRecorderSupported() && !this._hasLiveSessionMicStream()) {
      this._ensureSessionMicStream(genId).catch(() => {});
    }

    this.onTranscript({ interim: '', final: '' });
    await this._beepFn();
    if (genId !== this._sessionGenId) return;
    await this._beginListening(genId, { deadline: Date.now() + LISTEN_WINDOW_MS });
  }

  _getPatternKey(item) {
    const scale = this.questionsConfig?.scales?.[item.type] || [];
    const labels = scale.map((s) => s.label).join('|');
    return `${item.type}:${labels}`;
  }

  _buildPatternAnnouncement(item) {
    if (item.type === 'likert_5') {
      const scale = this.questionsConfig?.scales?.likert_5 || [];
      const labels = scale.map((s) => s.label).filter(Boolean);
      if (labels.length > 0) {
        const last = labels[labels.length - 1];
        const rest = labels.slice(0, -1).join(', ');
        return `Please answer using: ${rest}, or ${last}.`;
      }
      return '';
    }
    if (item.type === 'yes_no') {
      return 'For the following question, please answer Yes or No.';
    }
    return 'For the following question, please speak your comment, or say skip.';
  }

  _buildItemPrompt(item) {
    // Concise question readback ending with the ready cue immediately before the 100ms guard + beep
    return `Item ${item.number}: ${item.text}. Record your response.`;
  }

  _speakSequence(texts, genId) {
    return new Promise((resolve) => {
      if (!isSpeechSynthesisSupported() || texts.length === 0) {
        resolve(true);
        return;
      }

      let idx = 0;
      const speakNext = () => {
        if (genId !== this._sessionGenId) {
          resolve(false);
          return;
        }
        if (idx >= texts.length) {
          resolve(true);
          return;
        }

        const utterance = new SpeechSynthesisUtterance(texts[idx]);
        this._currentUtterance = utterance;
        utterance.lang = this._lang;
        utterance.rate = 1.02;
        utterance.pitch = 1.0;

        utterance.onend = () => {
          this._currentUtterance = null;
          idx += 1;
          speakNext();
        };
        utterance.onerror = () => {
          this._currentUtterance = null;
          if (genId !== this._sessionGenId) {
            resolve(false);
            return;
          }
          idx += 1;
          speakNext();
        };

        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          resolve(true);
        }
      };

      speakNext();
    });
  }

  _waitAndListen(genId) {
    return new Promise((resolve) => {
      // 100ms reverb guard after speechSynthesis.onend -> ready beep -> capture live
      this._delayTimer = setTimeout(async () => {
        this._delayTimer = null;
        if (genId !== this._sessionGenId) {
          resolve();
          return;
        }
        await this._beepFn();
        if (genId !== this._sessionGenId) {
          resolve();
          return;
        }
        this._beginListening(genId, { deadline: Date.now() + LISTEN_WINDOW_MS }).finally(resolve);
      }, POST_TTS_REVERB_GUARD_MS);
    });
  }

  async _beginListening(genId, opts = {}) {
    if (genId !== this._sessionGenId) return;

    // Release any lingering session AudioProofRecorder so listening has exclusive mic access
    if (this.audioRecorder && this.audioRecorder.isRecording) {
      try {
        this.audioRecorder.pause();
      } catch {
        // ignore
      }
    }

    // Primary engine: Gemini Flash-Lite Audio via Supabase Edge Function + pre-warmed stream + VAD
    if (this._geminiAvailable && isMediaRecorderSupported()) {
      const handled = await this._listenWithGeminiAudio(genId);
      if (handled || genId !== this._sessionGenId) return;
      // Release pre-warmed MediaStream before falling back to Web Speech API so mic isn't contended
      this._releaseSessionMicStream();
    }

    await this._listenWithWebSpeech(genId, opts);
  }

  /**
   * Captures a noise-suppressed audio clip using the pre-warmed session MediaStream
   * (launching MediaRecorder in <20ms post-beep) and sends it to the Gemini Audio Edge Function.
   * Returns true if handled, false if caller should fall back to Web Speech API.
   */
  async _listenWithGeminiAudio(genId) {
    let stream = null;
    try {
      stream = await this._ensureSessionMicStream(genId);
    } catch (err) {
      if (genId !== this._sessionGenId) return true;
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        this.onNotice({
          type: 'error',
          message: 'Microphone permission was denied. Allow mic access or use tap buttons.',
        });
        this.interruptToManual();
        return true;
      }
      return false;
    }

    if (!stream || genId !== this._sessionGenId) {
      return true;
    }

    this._setState(VOICE_STATES.LISTENING);
    this.onNotice({
      type: 'info',
      message: 'Beep! Speak your answer now…',
    });

    const mimeType = detectRecorderMimeType();
    const chunks = [];
    let recorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 24000,
      });
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    // Lightweight Voice Activity Detection (VAD) reusing singleton AudioContext
    let vadSource = null;
    let analyser = null;
    let vadInterval = null;
    let speechStarted = false;
    let speechEndedAt = null;
    let stopped = false;

    const maxWaitForSpeechMs = 10000;
    const maxSpeechDurationMs = this._currentItem?.type === 'short_text' ? 12000 : 4500;
    const silenceStopMs = this._currentItem?.type === 'short_text' ? 1500 : 850;
    const startedAt = Date.now();
    let speechStartedAt = null;
    let noiseFloorSum = 0;
    let noiseFloorSamples = 0;

    const recordingPromise = new Promise((resolve) => {
      const cleanupAndStop = (aborted = false) => {
        if (stopped) return;
        stopped = true;
        if (vadInterval) {
          clearInterval(vadInterval);
          vadInterval = null;
        }
        if (vadSource) {
          try {
            vadSource.disconnect();
          } catch {
            // ignore
          }
          vadSource = null;
        }
        this._activeVadStop = null;

        if (aborted) {
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch {
            // ignore
          }
          resolve(null);
          return;
        }

        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
          resolve({ blob, mimeType: recorder.mimeType || mimeType, speechStarted });
        };

        try {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          } else {
            resolve({ blob: new Blob(chunks, { type: mimeType }), mimeType, speechStarted });
          }
        } catch {
          resolve(null);
        }
      };

      this._activeVadStop = () => cleanupAndStop(true);

      const sharedCtx = getSharedAudioContext();
      if (sharedCtx) {
        try {
          vadSource = sharedCtx.createMediaStreamSource(stream);
          analyser = sharedCtx.createAnalyser();
          analyser.fftSize = 512;
          vadSource.connect(analyser);
          const dataArray = new Uint8Array(analyser.fftSize);

          vadInterval = setInterval(() => {
            if (stopped || genId !== this._sessionGenId) {
              cleanupAndStop(true);
              return;
            }
            analyser.getByteTimeDomainData(dataArray);
            let sumSq = 0;
            for (let i = 0; i < dataArray.length; i += 1) {
              const norm = (dataArray[i] - 128) / 128;
              sumSq += norm * norm;
            }
            const rms = Math.sqrt(sumSq / dataArray.length);
            const now = Date.now();

            // Calibrate ambient noise floor over the first 200ms
            if (now - startedAt < 200) {
              noiseFloorSum += rms;
              noiseFloorSamples += 1;
              return;
            }

            const ambient =
              noiseFloorSamples > 0 ? noiseFloorSum / noiseFloorSamples : 0.008;
            const threshold = Math.max(0.018, Math.min(ambient * 2.4, 0.09));

            if (rms > threshold) {
              if (!speechStarted) {
                speechStarted = true;
                speechStartedAt = now;
                this.onNotice({ type: 'info', message: 'Hearing you…' });
              }
              speechEndedAt = null;
            } else if (speechStarted) {
              if (!speechEndedAt) {
                speechEndedAt = now;
              } else if (now - speechEndedAt >= silenceStopMs) {
                cleanupAndStop(false);
                return;
              }
            }

            if (speechStarted && now - speechStartedAt >= maxSpeechDurationMs) {
              cleanupAndStop(false);
            } else if (!speechStarted && now - startedAt >= maxWaitForSpeechMs) {
              cleanupAndStop(false);
            }
          }, 60);
        } catch {
          setTimeout(() => cleanupAndStop(false), 3500);
        }
      } else {
        setTimeout(() => cleanupAndStop(false), 3500);
      }

      recorder.start(200);
    });

    const recorded = await recordingPromise;
    if (!recorded || genId !== this._sessionGenId) return true;

    if (!recorded.speechStarted && recorded.blob.size < 1500) {
      await this._handleValidatedResult(
        {
          status: 'ambiguous',
          clarificationPrompt: 'I did not hear anything. Please speak right after the beep.',
        },
        '',
        genId
      );
      return true;
    }

    this._setState(VOICE_STATES.VALIDATING);
    this.onNotice({ type: 'info', message: 'Understanding with Gemini…' });

    try {
      const audioBase64 = await blobToBase64(recorded.blob);
      const scale =
        this.questionsConfig?.scales?.[this._currentItem.type] ||
        this.questionsConfig?.scales?.likert_5 ||
        [];

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);

      const res = await fetch(this.geminiAudioUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: DEFAULT_SUPABASE_KEY,
        },
        body: JSON.stringify({
          audioBase64,
          mimeType: recorded.mimeType,
          questionText: this._currentItem.text,
          questionType: this._currentItem.type,
          scale,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);
      if (genId !== this._sessionGenId) return true;

      if (res.status === 503) {
        this._geminiAvailable = false;
        this.onNotice({
          type: 'info',
          message: 'Using browser voice mode (add GEMINI_API_KEY in Supabase for Gemini Audio).',
        });
        return false;
      }

      if (!res.ok) {
        return false;
      }

      const data = await res.json();
      if (genId !== this._sessionGenId) return true;

      const transcript = String(data.transcript || '').trim();
      if (transcript) {
        this.onTranscript({ interim: '', final: transcript });
      }

      await this._handleValidatedResult(data, transcript, genId);
      return true;
    } catch {
      if (genId !== this._sessionGenId) return true;
      return false;
    }
  }

  async _validateCandidates(candidates) {
    const scale =
      this.questionsConfig?.scales?.[this._currentItem.type] ||
      this.questionsConfig?.scales?.likert_5 ||
      [];

    const unique = Array.from(
      new Set(candidates.map((c) => String(c || '').trim()).filter(Boolean))
    );

    if (unique.length === 0) {
      return {
        result: {
          status: 'ambiguous',
          clarificationPrompt: 'I did not hear a rating. Please say 1 to 5, or say repeat or skip.',
        },
        matchedTranscript: '',
      };
    }

    let firstResult = null;
    for (const candidate of unique) {
      const res = await validateResponse(candidate, this._currentItem, {
        scale,
        aiFallbackUrl: null,
      });
      if (!firstResult) firstResult = { result: res, matchedTranscript: candidate };
      if (res?.status === 'valid' || res?.status === 'command') {
        return { result: res, matchedTranscript: candidate };
      }
    }

    if (this.aiFallbackUrl) {
      const aiRes = await validateResponse(unique[0], this._currentItem, {
        scale,
        aiFallbackUrl: this.aiFallbackUrl,
      });
      return { result: aiRes, matchedTranscript: unique[0] };
    }

    return firstResult;
  }

  async _listenWithWebSpeech(genId, { deadline = null } = {}) {
    if (genId !== this._sessionGenId) return;

    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      this._setState(VOICE_STATES.MANUAL_IDLE);
      return;
    }

    const recognition = new RecognitionCtor();
    this._recognition = recognition;
    recognition.lang = this._lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;

    let finalTranscript = '';
    let latestInterim = '';
    let latestAlternatives = [];
    let soundDetected = false;
    let settled = false;
    let audioLive = false;
    let activeDeadline = deadline;

    const activateListeningUi = () => {
      if (audioLive || settled || genId !== this._sessionGenId) return;
      audioLive = true;
      if (this._audioStartFallbackTimer) {
        clearTimeout(this._audioStartFallbackTimer);
        this._audioStartFallbackTimer = null;
      }
      if (!activeDeadline) {
        activeDeadline = Date.now() + LISTEN_WINDOW_MS;
      }
      this._setState(VOICE_STATES.LISTENING);
      const secsLeft = Math.max(1, Math.round((activeDeadline - Date.now()) / 1000));
      this.onNotice({
        type: 'info',
        message: `Listening — speak your answer now (${secsLeft}s window)…`,
      });
      const remainingTotal = Math.max(1000, activeDeadline - Date.now());
      this._listenTimeoutTimer = setTimeout(() => {
        stopAndProcess();
      }, remainingTotal);
    };

    const stopAndProcess = async () => {
      if (settled || genId !== this._sessionGenId) return;
      settled = true;
      this._clearTimers();

      if (this._recognition === recognition) {
        this._recognition = null;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.onaudiostart = null;
        recognition.onsoundstart = null;
        recognition.onspeechstart = null;
        try {
          recognition.stop();
        } catch {
          // ignore
        }
      }

      const candidates = [
        finalTranscript,
        latestInterim,
        ...latestAlternatives,
      ].filter(Boolean);

      const remainingMs = activeDeadline ? activeDeadline - Date.now() : 0;
      if (candidates.length === 0 && remainingMs > 1500) {
        this._delayTimer = setTimeout(() => {
          this._delayTimer = null;
          if (genId === this._sessionGenId) {
            this._listenWithWebSpeech(genId, { deadline: activeDeadline });
          }
        }, 120);
        return;
      }

      if (candidates.length === 0 && !soundDetected) {
        this.onNotice({
          type: 'warning',
          message:
            'No microphone audio detected. Check mic input or tap an answer.',
        });
      }

      this._setState(VOICE_STATES.VALIDATING);
      const validated = await this._validateCandidates(candidates);
      if (genId !== this._sessionGenId) return;
      await this._handleValidatedResult(validated.result, validated.matchedTranscript, genId);
    };

    // Wait for onaudiostart (with 400ms fallback) before flipping UI to Vermilion "Listening…"
    // and before starting the silence/no-speech timeout.
    this._audioStartFallbackTimer = setTimeout(activateListeningUi, AUDIO_START_FALLBACK_MS);

    recognition.onaudiostart = () => {
      activateListeningUi();
    };

    recognition.onsoundstart = () => {
      if (genId !== this._sessionGenId || settled) return;
      activateListeningUi();
      soundDetected = true;
      this.onNotice({ type: 'info', message: 'Hearing sound…' });
    };

    recognition.onspeechstart = () => {
      if (genId !== this._sessionGenId || settled) return;
      activateListeningUi();
      soundDetected = true;
      this.onNotice({ type: 'info', message: 'Hearing speech…' });
    };

    recognition.onresult = (event) => {
      if (genId !== this._sessionGenId || settled) return;
      activateListeningUi();

      let interim = '';
      let finalChunk = '';
      const altBucket = [];

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        for (let a = 0; a < res.length; a += 1) {
          if (res[a]?.transcript) {
            altBucket.push(res[a].transcript.trim());
          }
        }
        if (res.isFinal) {
          finalChunk += ` ${res[0].transcript}`;
        } else {
          interim += ` ${res[0].transcript}`;
        }
      }

      if (finalChunk.trim()) {
        finalTranscript = `${finalTranscript} ${finalChunk}`.trim();
      }
      if (interim.trim()) {
        latestInterim = interim.trim();
      }
      if (altBucket.length > 0) {
        latestAlternatives = altBucket;
      }

      this.onTranscript({
        interim: latestInterim,
        final: finalTranscript,
      });

      if (this._currentItem?.type !== 'short_text') {
        if (this._commitDebounceTimer) clearTimeout(this._commitDebounceTimer);
        this._commitDebounceTimer = setTimeout(async () => {
          if (settled || genId !== this._sessionGenId) return;
          const quickCandidates = [
            finalChunk.trim(),
            latestInterim,
            ...latestAlternatives,
            finalTranscript,
          ].filter(Boolean);
          const { result } = await this._validateCandidates(quickCandidates);
          if (genId !== this._sessionGenId || settled) return;
          if (result?.status === 'valid' || result?.status === 'command') {
            stopAndProcess();
          }
        }, FAST_COMMIT_DEBOUNCE_MS);
      } else if (finalTranscript.trim().length > 2) {
        if (this._commitDebounceTimer) clearTimeout(this._commitDebounceTimer);
        this._commitDebounceTimer = setTimeout(() => {
          stopAndProcess();
        }, 1500);
      }
    };

    recognition.onerror = (event) => {
      if (genId !== this._sessionGenId || settled) return;
      const errCode = event?.error || 'unknown';

      if (errCode === 'aborted') {
        settled = true;
        this._clearTimers();
        return;
      }

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        settled = true;
        this._clearTimers();
        this._recognition = null;
        this.onNotice({
          type: 'error',
          message: 'Microphone permission was denied. Allow mic access or use tap buttons.',
        });
        this.interruptToManual();
        return;
      }

      if (errCode === 'audio-capture') {
        this.onNotice({
          type: 'error',
          message: 'Microphone is busy or unavailable. Close other mic apps and press Resume Voice.',
        });
        this.pause();
        settled = true;
        this._clearTimers();
        return;
      }

      stopAndProcess();
    };

    recognition.onend = () => {
      if (genId !== this._sessionGenId || settled) return;
      stopAndProcess();
    };

    try {
      recognition.start();
    } catch {
      if (genId === this._sessionGenId) {
        this._clearTimers();
        this.onNotice({
          type: 'warning',
          message: 'Could not start voice listener. Tap an answer or press Resume Voice.',
        });
        this._setState(VOICE_STATES.PAUSED);
      }
    }
  }

  async _handleValidatedResult(result, matchedTranscript, genId) {
    if (genId !== this._sessionGenId || !this._currentItem) return;

    if (result?.status === 'command') {
      const cmd = result.command;
      if (cmd === 'pause') {
        this.pause();
        this.onCommand('pause');
        return;
      }
      if (cmd === 'repeat') {
        this.onCommand('repeat');
        this.repeatCurrent();
        return;
      }
      if (cmd === 'back') {
        this._setState(VOICE_STATES.SPEAKING_QUESTION);
        await this._speakSequence(['Going back to the previous question.'], genId);
        if (genId !== this._sessionGenId) return;
      }
      this.onCommand(cmd);
      return;
    }

    if (result?.status === 'valid') {
      this._clarifyRetries = 0;
      const confirmText =
        this._currentItem.type === 'short_text'
          ? 'Comment recorded.'
          : result.label
            ? `Selected ${result.label}.`
            : `Selected ${result.value}.`;
      this.onNotice({ type: 'info', message: confirmText });
      this._setState(VOICE_STATES.SPEAKING_QUESTION);
      await this._speakSequence([confirmText], genId);
      if (genId !== this._sessionGenId) return;

      this.onAnswer({
        item: this._currentItem,
        value: result.value,
        label: result.label,
        note: result.note || '',
        transcript: matchedTranscript,
      });
      return;
    }

    // Ambiguous response -> clarification loop (max 2 retries)
    this._clarifyRetries += 1;
    if (this._clarifyRetries <= MAX_CLARIFY_RETRIES) {
      this._setState(VOICE_STATES.CLARIFYING);
      const prompt =
        result?.clarificationPrompt ||
        'I did not catch a clear answer. Please repeat your selection, or say skip.';
      this.onNotice({ type: 'info', message: prompt });

      const spokeOk = await this._speakSequence([prompt], genId);
      if (!spokeOk || genId !== this._sessionGenId) return;
      await this._waitAndListen(genId);
    } else {
      const fallbackPrompt =
        'Voice input was unclear. Tap an answer or press Resume Voice when ready.';
      this.onNotice({ type: 'warning', message: fallbackPrompt });
      await this._speakSequence([fallbackPrompt], genId);
      if (genId !== this._sessionGenId) return;
      this.pause();
    }
  }
}

/**
 * Lightweight one-shot dictation helper for ProfileScreen text inputs.
 */
export function startFieldDictation({ onResult, onInterim, onError, onEnd } = {}) {
  const RecognitionCtor = getSpeechRecognitionCtor();
  if (!RecognitionCtor) {
    onError?.('Speech recognition is not supported in this browser.');
    return () => {};
  }

  const recognition = new RecognitionCtor();
  recognition.lang = getDefaultLang();
  recognition.continuous = false;
  recognition.interimResults = true;

  let finalVal = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const chunk = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalVal = `${finalVal} ${chunk}`.trim();
      } else {
        interim += chunk;
      }
    }
    if (interim) onInterim?.(interim.trim());
    if (finalVal) onResult?.(finalVal);
  };

  recognition.onerror = (event) => {
    if (event?.error !== 'aborted') {
      onError?.(event?.error || 'Dictation error');
    }
  };

  recognition.onend = () => {
    onEnd?.();
  };

  try {
    recognition.start();
  } catch (err) {
    onError?.(err?.message || 'Unable to start dictation');
  }

  return () => {
    try {
      recognition.abort();
    } catch {
      // ignore
    }
  };
}
