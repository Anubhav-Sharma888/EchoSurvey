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
const POST_TTS_DELAY_MS = 200;
const LISTEN_WINDOW_MS = 12000;
const FAST_COMMIT_DEBOUNCE_MS = 180;

export function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported() {
  return Boolean(getSpeechRecognitionCtor());
}

export function isSpeechSynthesisSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
}

function getDefaultLang() {
  return 'en-US';
}

/**
 * Play a clear, unmistakable voicemail-style beep and resolve right when it ends,
 * so the user knows the exact moment the 12-second microphone window opens.
 */
function playVoicemailBeep() {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      resolve();
      return;
    }

    try {
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);

      setTimeout(() => {
        ctx.close?.().catch?.(() => {});
        resolve();
      }, 250);
    } catch {
      resolve();
    }
  });
}

export class VoiceController {
  constructor({
    questionsConfig,
    audioRecorder = null,
    audioConsent = false,
    aiFallbackUrl = null,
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

    this.onStateChange = onStateChange;
    this.onTranscript = onTranscript;
    this.onAnswer = onAnswer;
    this.onCommand = onCommand;
    this.onNotice = onNotice;
    this.onComplete = onComplete;

    this.state = VOICE_STATES.MANUAL_IDLE;
    this._runId = 0;
    this._recognition = null;
    this._delayTimer = null;
    this._listenTimeoutTimer = null;
    this._commitDebounceTimer = null;
    this._wakeLock = null;
    this._introSpoken = false;
    this._announcedSections = new Set();
    this._clarifyRetries = 0;
    this._currentItem = null;
    this._currentSection = null;
    this._currentUtterance = null;
    this._lang = lang;
    // Never run concurrent getUserMedia/MediaRecorder while SpeechRecognition is active:
    // on Windows, macOS, Android, and iOS, holding a MediaRecorder mic stream starves
    // SpeechRecognition and causes empty "no-speech" failures. Audio proof is captured
    // cleanly via the dedicated 10-second verification clip on the Review screen.
    this._concurrentAudioBlocked = true;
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
  }

  _abortRecognition() {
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
   * Immediately stops TTS, aborts STT, pauses AudioProofRecorder,
   * releases wake lock, and sets state to MANUAL_IDLE.
   */
  interruptToManual() {
    this._runId += 1;
    this._clearTimers();
    this._cancelSpeech();
    this._abortRecognition();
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
    this._runId += 1;
    this._clearTimers();
    this._cancelSpeech();
    this._abortRecognition();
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
        message: 'Speech recognition is not supported in this browser. Please use tap mode.',
      });
      this._setState(VOICE_STATES.MANUAL_IDLE);
      return;
    }

    const runId = ++this._runId;
    this._clearTimers();
    this._cancelSpeech();
    this._abortRecognition();

    this._currentItem = item;
    this._currentSection = section;
    this._clarifyRetries = 0;

    await this._acquireWakeLock();
    if (runId !== this._runId) return;

    this._setState(VOICE_STATES.SPEAKING_QUESTION);
    this.onTranscript({ interim: '', final: '' });

    const utterances = [];

    if (!skipIntro && !this._introSpoken && this.questionsConfig?.scaleIntro) {
      utterances.push(this.questionsConfig.scaleIntro);
      this._introSpoken = true;
    }

    if (section && !this._announcedSections.has(section.id)) {
      utterances.push(`Section ${section.number}: ${section.title}.`);
      this._announcedSections.add(section.id);
    }

    utterances.push(this._buildItemPrompt(item));

    const spokeOk = await this._speakSequence(utterances, runId);
    if (!spokeOk || runId !== this._runId) return;

    await this._waitAndListen(runId);
  }

  repeatCurrent() {
    if (!this._currentItem) return;
    this.startItem(this._currentItem, this._currentSection, { skipIntro: true });
  }

  /**
   * Direct Push-to-Talk: starts SpeechRecognition immediately inside the user's
   * click gesture with ZERO TTS beforehand (eliminates Bluetooth/Windows TTS->STT
   * audio-session switching issues).
   */
  listenNow(item, section) {
    if (!item) return;
    if (!isSpeechRecognitionSupported()) {
      this.onNotice({
        type: 'warning',
        message: 'Speech recognition is not supported in this browser. Please use tap mode.',
      });
      return;
    }

    const runId = ++this._runId;
    this._clearTimers();
    this._cancelSpeech();
    this._abortRecognition();

    this._currentItem = item;
    this._currentSection = section;
    this._clarifyRetries = 0;

    this.onTranscript({ interim: '', final: '' });
    this._beginListening(runId, { allowQuickRetry: false });
  }

  _buildItemPrompt(item) {
    if (item.type === 'likert_5') {
      return `Item ${item.number}: ${item.text}. Rate 1 to 5.`;
    }
    if (item.type === 'yes_no') {
      return `Item ${item.number}: ${item.text}. Please say yes or no.`;
    }
    return `Item ${item.number}: ${item.text}. Please speak your response, or say skip.`;
  }

  _speakSequence(texts, runId) {
    return new Promise((resolve) => {
      if (!isSpeechSynthesisSupported() || texts.length === 0) {
        resolve(true);
        return;
      }

      let idx = 0;
      const speakNext = () => {
        if (runId !== this._runId) {
          resolve(false);
          return;
        }
        if (idx >= texts.length) {
          resolve(true);
          return;
        }

        const utterance = new SpeechSynthesisUtterance(texts[idx]);
        // Keep strong reference so Chrome does not garbage-collect utterance mid-speech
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
          if (runId !== this._runId) {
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

  _waitAndListen(runId) {
    return new Promise((resolve) => {
      this._delayTimer = setTimeout(async () => {
        this._delayTimer = null;
        if (runId !== this._runId) {
          resolve();
          return;
        }
        // Voicemail-style beep: play crisp beep BEFORE opening the 12-second mic window
        await playVoicemailBeep();
        if (runId !== this._runId) {
          resolve();
          return;
        }
        this._beginListening(runId, { deadline: Date.now() + LISTEN_WINDOW_MS }).finally(resolve);
      }, POST_TTS_DELAY_MS);
    });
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

    // First pass: check all STT alternatives locally (zero latency, handles noisy homophones)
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

    // Second pass: if all alternatives were ambiguous and AI fallback is configured, try once on best candidate
    if (this.aiFallbackUrl) {
      const aiRes = await validateResponse(unique[0], this._currentItem, {
        scale,
        aiFallbackUrl: this.aiFallbackUrl,
      });
      return { result: aiRes, matchedTranscript: unique[0] };
    }

    return firstResult;
  }

  async _beginListening(runId, { deadline = Date.now() + LISTEN_WINDOW_MS } = {}) {
    if (runId !== this._runId) return;

    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      this._setState(VOICE_STATES.MANUAL_IDLE);
      return;
    }

    this._setState(VOICE_STATES.LISTENING);
    const secsLeft = Math.max(1, Math.round((deadline - Date.now()) / 1000));
    this.onNotice({
      type: 'info',
      message: `Beep! Speak your rating (1–5) now (${secsLeft}s window)…`,
    });

    // Release any lingering MediaRecorder stream so SpeechRecognition has exclusive mic access
    if (this.audioRecorder && this.audioRecorder.isRecording) {
      try {
        this.audioRecorder.pause();
      } catch {
        // ignore
      }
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

    const stopAndProcess = async () => {
      if (settled || runId !== this._runId) return;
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

      // Keep the full 12-second window alive: if Chrome's internal silence detector
      // ends recognition early with zero speech and >1.5s still remain, silently restart!
      const remainingMs = deadline - Date.now();
      if (candidates.length === 0 && remainingMs > 1500) {
        this._delayTimer = setTimeout(() => {
          this._delayTimer = null;
          if (runId === this._runId) {
            this._beginListening(runId, { deadline });
          }
        }, 120);
        return;
      }

      if (candidates.length === 0 && !soundDetected) {
        this.onNotice({
          type: 'warning',
          message:
            'No microphone audio detected during the 12s window. Check mic input or tap an answer.',
        });
      }

      await this._handleTranscriptCandidates(candidates, runId);
    };

    const remainingTotal = Math.max(1000, deadline - Date.now());
    this._listenTimeoutTimer = setTimeout(() => {
      stopAndProcess();
    }, remainingTotal);

    recognition.onaudiostart = () => {
      if (runId !== this._runId || settled) return;
      this.onNotice({ type: 'info', message: 'Mic listening — speak 1 to 5 now…' });
    };

    recognition.onsoundstart = () => {
      if (runId !== this._runId || settled) return;
      soundDetected = true;
      this.onNotice({ type: 'info', message: 'Hearing sound…' });
    };

    recognition.onspeechstart = () => {
      if (runId !== this._runId || settled) return;
      soundDetected = true;
      this.onNotice({ type: 'info', message: 'Hearing speech…' });
    };

    recognition.onresult = (event) => {
      if (runId !== this._runId || settled) return;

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

      // Fast-commit debounce: for likert_5 & yes_no, commit within 150ms of hearing a valid
      // rating or command — check newest chunk & interim FIRST so prior noise never blocks it.
      if (this._currentItem?.type !== 'short_text') {
        if (this._commitDebounceTimer) clearTimeout(this._commitDebounceTimer);
        this._commitDebounceTimer = setTimeout(async () => {
          if (settled || runId !== this._runId) return;
          const quickCandidates = [
            finalChunk.trim(),
            latestInterim,
            ...latestAlternatives,
            finalTranscript,
          ].filter(Boolean);
          const { result } = await this._validateCandidates(quickCandidates);
          if (runId !== this._runId || settled) return;
          if (result?.status === 'valid' || result?.status === 'command') {
            stopAndProcess();
          }
        }, FAST_COMMIT_DEBOUNCE_MS);
      } else if (finalTranscript.trim().length > 2) {
        // For short_text, wait slightly longer (1.5s after final chunk) so user can finish sentence
        if (this._commitDebounceTimer) clearTimeout(this._commitDebounceTimer);
        this._commitDebounceTimer = setTimeout(() => {
          stopAndProcess();
        }, 1500);
      }
    };

    recognition.onerror = (event) => {
      if (runId !== this._runId || settled) return;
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
          message: 'Microphone permission was denied. Allow mic access in browser settings or use tap buttons.',
        });
        this.interruptToManual();
        return;
      }

      if (errCode === 'audio-capture') {
        this.onNotice({
          type: 'error',
          message: 'Microphone is busy or unavailable (close other voice/mic apps and press Resume Voice).',
        });
        this.pause();
        settled = true;
        this._clearTimers();
        return;
      }

      if (errCode === 'network') {
        this.onNotice({
          type: 'error',
          message: 'Browser speech service network error. Check internet or use tap mode.',
        });
        this.pause();
        settled = true;
        this._clearTimers();
        return;
      }

      stopAndProcess();
    };

    recognition.onend = () => {
      if (runId !== this._runId || settled) return;
      stopAndProcess();
    };

    try {
      recognition.start();
    } catch {
      if (runId === this._runId) {
        this._clearTimers();
        this.onNotice({
          type: 'warning',
          message: 'Could not start voice listener. Tap an answer or press Resume Voice.',
        });
        this._setState(VOICE_STATES.PAUSED);
      }
    }
  }

  async _handleTranscriptCandidates(candidates, runId) {
    if (runId !== this._runId || !this._currentItem) return;

    this._setState(VOICE_STATES.VALIDATING);

    let result;
    let matchedTranscript = candidates[0] || '';
    try {
      const validated = await this._validateCandidates(candidates);
      result = validated.result;
      matchedTranscript = validated.matchedTranscript;
    } catch {
      result = {
        status: 'ambiguous',
        clarificationPrompt: 'Sorry, I could not validate that. Please try again.',
      };
    }

    if (runId !== this._runId) return;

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
        await this._speakSequence(['Going back to the previous question.'], runId);
        if (runId !== this._runId) return;
      }
      this.onCommand(cmd);
      return;
    }

    if (result?.status === 'valid') {
      this._clarifyRetries = 0;
      // Speak concise confirmation readback so user hears exactly what was selected
      const confirmText =
        this._currentItem.type === 'short_text'
          ? 'Comment recorded.'
          : result.label && String(result.label) !== String(result.value)
            ? `Selected ${result.value}, ${result.label}.`
            : `Selected ${result.value}.`;
      this.onNotice({ type: 'info', message: confirmText });
      this._setState(VOICE_STATES.SPEAKING_QUESTION);
      await this._speakSequence([confirmText], runId);
      if (runId !== this._runId) return;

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
        'I did not catch a clear rating. Please say a number from 1 to 5, or say skip.';
      this.onNotice({ type: 'info', message: prompt });

      const spokeOk = await this._speakSequence([prompt], runId);
      if (!spokeOk || runId !== this._runId) return;
      await this._waitAndListen(runId);
    } else {
      const fallbackPrompt =
        'Voice input was unclear. Tap an answer or press Resume Voice when ready.';
      this.onNotice({ type: 'warning', message: fallbackPrompt });
      await this._speakSequence([fallbackPrompt], runId);
      if (runId !== this._runId) return;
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
