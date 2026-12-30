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
const POST_TTS_DELAY_MS = 250;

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

export class VoiceController {
  constructor({
    questionsConfig,
    audioRecorder = null,
    audioConsent = false,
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
    this._wakeLock = null;
    this._introSpoken = false;
    this._announcedSections = new Set();
    this._clarifyRetries = 0;
    this._currentItem = null;
    this._currentSection = null;
    this._lang = 'en-US';
  }

  setAudioConsent(enabled) {
    this.audioConsent = Boolean(enabled);
  }

  setAudioRecorder(recorder) {
    this.audioRecorder = recorder;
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
      // Wake lock is optional; ignore browser restrictions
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
        utterance.lang = this._lang;
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        utterance.onend = () => {
          idx += 1;
          speakNext();
        };
        utterance.onerror = () => {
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
      this._delayTimer = setTimeout(() => {
        this._delayTimer = null;
        if (runId !== this._runId) {
          resolve();
          return;
        }
        this._beginListening(runId).finally(resolve);
      }, POST_TTS_DELAY_MS);
    });
  }

  async _beginListening(runId) {
    if (runId !== this._runId) return;

    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      this._setState(VOICE_STATES.MANUAL_IDLE);
      return;
    }

    this._setState(VOICE_STATES.LISTENING);

    if (this.audioConsent && this.audioRecorder) {
      try {
        if (this.audioRecorder.isPaused) {
          this.audioRecorder.resume();
        } else if (!this.audioRecorder.isRecording) {
          this.audioRecorder.start();
        }
      } catch {
        // ignore audio recorder errors so survey continues
      }
    }

    const recognition = new RecognitionCtor();
    this._recognition = recognition;
    recognition.lang = this._lang;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let finalTranscript = '';
    let settled = false;

    const finishWithTranscript = async (transcriptText) => {
      if (settled || runId !== this._runId) return;
      settled = true;
      this._recognition = null;
      await this._handleTranscript(transcriptText, runId);
    };

    recognition.onresult = (event) => {
      if (runId !== this._runId) return;
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        if (res.isFinal) {
          finalChunk += res[0].transcript;
        } else {
          interim += res[0].transcript;
        }
      }
      if (finalChunk) {
        finalTranscript = `${finalTranscript} ${finalChunk}`.trim();
      }
      this.onTranscript({ interim: interim.trim(), final: finalTranscript });
    };

    recognition.onerror = (event) => {
      if (runId !== this._runId || settled) return;
      const errCode = event?.error || 'unknown';

      if (errCode === 'aborted') {
        settled = true;
        return;
      }

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        settled = true;
        this._recognition = null;
        this.onNotice({
          type: 'error',
          message: 'Microphone permission was denied. You can continue using tap buttons.',
        });
        this.interruptToManual();
        return;
      }

      // no-speech, network, audio-capture -> trigger clarification flow
      finishWithTranscript(finalTranscript);
    };

    recognition.onend = () => {
      if (runId !== this._runId || settled) return;
      finishWithTranscript(finalTranscript);
    };

    try {
      recognition.start();
    } catch {
      if (runId === this._runId) {
        this.onNotice({
          type: 'warning',
          message: 'Could not start voice listener. Tap an answer or press Resume Voice.',
        });
        this._setState(VOICE_STATES.PAUSED);
      }
    }
  }

  async _handleTranscript(transcript, runId) {
    if (runId !== this._runId || !this._currentItem) return;

    this._setState(VOICE_STATES.VALIDATING);

    const scale =
      this.questionsConfig?.scales?.[this._currentItem.type] ||
      this.questionsConfig?.scales?.likert_5 ||
      [];

    let result;
    try {
      result = await validateResponse(transcript, this._currentItem, { scale });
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
      // 'back' or 'skip' — let React App navigate and start the next item
      this.onCommand(cmd);
      return;
    }

    if (result?.status === 'valid') {
      this._clarifyRetries = 0;
      this.onAnswer({
        item: this._currentItem,
        value: result.value,
        label: result.label,
        note: result.note || '',
        transcript,
      });
      return;
    }

    // Ambiguous response -> clarification loop (max 2 retries)
    this._clarifyRetries += 1;
    if (this._clarifyRetries <= MAX_CLARIFY_RETRIES) {
      this._setState(VOICE_STATES.CLARIFYING);
      const prompt =
        result?.clarificationPrompt ||
        'I did not catch a clear answer. Please say a rating from 1 to 5, or say skip.';
      this.onNotice({ type: 'info', message: prompt });

      const spokeOk = await this._speakSequence([prompt], runId);
      if (!spokeOk || runId !== this._runId) return;
      await this._waitAndListen(runId);
    } else {
      const fallbackPrompt =
        'Voice input was unclear. You can tap your answer on screen or press Resume Voice.';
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
  recognition.lang = 'en-US';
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
