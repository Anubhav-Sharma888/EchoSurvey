import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import questionsConfig from '../../data/questions.json';
import { VoiceController, VOICE_STATES } from '../voiceController.js';
import { deleteSurvey } from '../../services/supabaseClient.js';

describe('VoiceController Post-Beep Sequencing & Mid-Beep Interrupt', () => {
  let originalWindow;
  let originalUtterance;

  beforeEach(() => {
    originalWindow = globalThis.window;
    originalUtterance = globalThis.SpeechSynthesisUtterance;
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
    if (originalUtterance === undefined) {
      delete globalThis.SpeechSynthesisUtterance;
    } else {
      globalThis.SpeechSynthesisUtterance = originalUtterance;
    }
    vi.restoreAllMocks();
  });

  it('plays ready beep strictly AFTER TTS onend and BEFORE recording starts', async () => {
    const timeline = [];

    globalThis.SpeechSynthesisUtterance = class MockUtterance {
      constructor(text) {
        this.text = text;
        this.onend = null;
        this.onerror = null;
      }
    };

    class MockSpeechRecognition {
      start() {
        timeline.push('record_start');
        // Fire onaudiostart immediately so LISTENING activates
        setTimeout(() => this.onaudiostart?.(), 5);
      }
      stop() {}
      abort() {}
    }

    globalThis.window = {
      SpeechRecognition: MockSpeechRecognition,
      speechSynthesis: {
        cancel: vi.fn(),
        speak: (utt) => {
          timeline.push('tts_start');
          setTimeout(() => {
            timeline.push('tts_end');
            utt.onend?.();
          }, 10);
        },
      },
    };

    const beepFn = vi.fn(async () => {
      timeline.push('beep_start');
      await new Promise((r) => setTimeout(r, 15));
      timeline.push('beep_end');
    });

    const controller = new VoiceController({
      questionsConfig,
      geminiAudioUrl: '', // exercise deterministic Web Speech path
      beepFn,
    });
    controller._geminiAvailable = false;

    const item = questionsConfig.sections[0].items[0];
    const section = questionsConfig.sections[0];

    await controller.startItem(item, section, { skipIntro: true });
    // Wait briefly for mock onaudiostart
    await new Promise((r) => setTimeout(r, 20));

    const lastTtsEnd = timeline.lastIndexOf('tts_end');
    const beepStart = timeline.indexOf('beep_start');
    const beepEnd = timeline.indexOf('beep_end');
    const recordStart = timeline.indexOf('record_start');

    expect(beepFn).toHaveBeenCalledTimes(1);
    expect(lastTtsEnd).toBeGreaterThanOrEqual(0);
    expect(beepStart).toBeGreaterThan(lastTtsEnd);
    expect(beepEnd).toBeGreaterThan(beepStart);
    expect(recordStart).toBeGreaterThan(beepEnd);

    controller.destroy();
  });

  it('aborts recording cleanly when interruptToManual() is called mid-beep', async () => {
    const recordStartSpy = vi.fn();
    const trackStopSpy = vi.fn();

    globalThis.SpeechSynthesisUtterance = class MockUtterance {
      constructor(text) {
        this.text = text;
        this.onend = null;
        this.onerror = null;
      }
    };

    class MockSpeechRecognition {
      start() {
        recordStartSpy();
      }
      stop() {}
      abort() {}
    }

    globalThis.window = {
      SpeechRecognition: MockSpeechRecognition,
      speechSynthesis: {
        cancel: vi.fn(),
        speak: (utt) => {
          setTimeout(() => utt.onend?.(), 5);
        },
      },
    };

    let resolveBeep;
    const beepFn = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveBeep = resolve;
        })
    );

    const controller = new VoiceController({
      questionsConfig,
      geminiAudioUrl: '',
      beepFn,
    });
    controller._geminiAvailable = false;
    // Simulate a pre-warmed mic stream to verify zero zombie track leaks
    controller._sessionMicStream = {
      getTracks: () => [{ stop: trackStopSpy, readyState: 'live' }],
      getAudioTracks: () => [{ stop: trackStopSpy, readyState: 'live' }],
    };

    const item = questionsConfig.sections[0].items[0];
    const section = questionsConfig.sections[0];

    const startPromise = controller.startItem(item, section, { skipIntro: true });

    // Wait until beepFn is in-flight (after TTS + 100ms reverb guard)
    await vi.waitFor(() => {
      expect(beepFn).toHaveBeenCalledTimes(1);
    });

    // Interrupt MID-BEEP
    controller.interruptToManual();
    // Now resolve the beep promise
    resolveBeep();
    await startPromise;

    expect(recordStartSpy).not.toHaveBeenCalled();
    expect(trackStopSpy).toHaveBeenCalledTimes(1);
    expect(controller.getState()).toBe(VOICE_STATES.MANUAL_IDLE);
  });
});

describe('deleteSurvey() RLS & Storage Cleanup', () => {
  it('throws a clear RLS error when 0 rows are returned from survey delete', async () => {
    const removeSpy = vi.fn().mockResolvedValue({ error: null });

    const mockClient = {
      storage: {
        from: () => ({ remove: removeSpy }),
      },
      from: (table) => {
        if (table === 'responses') {
          return {
            select: () => ({
              eq: async () => ({
                data: [{ pdf_path: 's1/r1/report.pdf', audio_path: 's1/r1/audio.webm' }],
                error: null,
              }),
            }),
            delete: () => ({
              eq: async () => ({ error: null }),
            }),
          };
        }
        if (table === 'surveys') {
          return {
            delete: () => ({
              eq: () => ({
                select: async () => ({ data: [], error: null }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };

    await expect(deleteSurvey('survey-123', mockClient)).rejects.toThrow(/RLS DELETE policy/i);
    expect(removeSpy).toHaveBeenCalledWith(['s1/r1/report.pdf', 's1/r1/audio.webm']);
  });
});
