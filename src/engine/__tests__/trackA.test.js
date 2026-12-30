import { describe, it, expect, vi, beforeEach } from 'vitest';
import questionsConfig from '../../data/questions.json';
import { validateResponse } from '../validator.js';
import { generateCheckedPdf } from '../pdfGenerator.js';
import { VoiceController, VOICE_STATES } from '../voiceController.js';

describe('EV FDM Questionnaire Data', () => {
  it('contains all 50 ENV01-ENV50 parameters across 7 sections plus additional_comments', () => {
    const envItems = questionsConfig.sections
      .slice(0, 7)
      .flatMap((sec) => sec.items);

    expect(envItems).toHaveLength(50);
    expect(envItems[0].id).toBe('ENV01');
    expect(envItems[49].id).toBe('ENV50');

    const commentsSection = questionsConfig.sections[7];
    expect(commentsSection.items[0].id).toBe('additional_comments');
    expect(commentsSection.items[0].type).toBe('short_text');
  });
});

describe('Track B Stub Contracts', () => {
  it('validateResponse parses likert_5, yes_no, commands, and ambiguous speech', async () => {
    const likertQ = { id: 'ENV01', type: 'likert_5' };
    const r1 = await validateResponse('four', likertQ);
    expect(r1.status).toBe('valid');
    expect(r1.value).toBe(4);

    const rCmd = await validateResponse('please repeat', likertQ);
    expect(rCmd.status).toBe('command');
    expect(rCmd.command).toBe('repeat');

    const rAmb = await validateResponse('banana', likertQ);
    expect(rAmb.status).toBe('ambiguous');
    expect(rAmb.clarificationPrompt).toBeTruthy();

    const rYn = await validateResponse('yes', { id: 'Q_YN', type: 'yes_no' });
    expect(rYn.status).toBe('valid');
    expect(rYn.value).toBe('yes');

    // Glued repeated digits on single-digit 1-5 scale take the latest valid digit
    const rGluedRepeat = await validateResponse('33', likertQ);
    expect(rGluedRepeat.status).toBe('valid');
    expect(rGluedRepeat.value).toBe(3);

    const rGluedCorrect = await validateResponse('32', likertQ);
    expect(rGluedCorrect.status).toBe('valid');
    expect(rGluedCorrect.value).toBe(2);

    // Revert-back voice phrases
    const rWrong = await validateResponse('wrong response', likertQ);
    expect(rWrong.status).toBe('command');
    expect(rWrong.command).toBe('back');

    const rPrevWrong = await validateResponse('previous answer was wrong', likertQ);
    expect(rPrevWrong.status).toBe('command');
    expect(rPrevWrong.command).toBe('back');
  });

  it('generateCheckedPdf returns { blob, base64, filename }', async () => {
    const payload = {
      submittedAt: new Date().toISOString(),
      consent: { research: true, audio: false, timestamp: new Date().toISOString() },
      profile: {
        name: 'Dr. Test',
        expertId: 'EXP-1',
        designation: 'Researcher',
        organization: 'EV Lab',
        expertise: 'Batteries',
        experienceYears: '10',
        date: '2026-12-30',
      },
      responses: {
        ENV01: {
          value: 5,
          label: 'Very High',
          mode: 'manual',
          note: '',
          timestamp: new Date().toISOString(),
        },
      },
      additionalComments: '',
      modeSummary: { voiceCount: 0, manualCount: 1 },
    };

    const result = await generateCheckedPdf(payload, questionsConfig);
    expect(result.blob).toBeInstanceOf(Blob);
    expect(result.blob.type).toBe('application/pdf');
    expect(typeof result.base64).toBe('string');
    expect(result.base64.length).toBeGreaterThan(100);
    expect(result.filename).toMatch(/\.pdf$/);
  });
});

describe('VoiceController Instant Tap Interrupt', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('immediately cancels TTS, aborts STT, pauses AudioProofRecorder, and sets MANUAL_IDLE', () => {
    const cancelSpy = vi.fn();
    const abortSpy = vi.fn();
    const pauseSpy = vi.fn();
    const states = [];

    globalThis.window = {
      speechSynthesis: { cancel: cancelSpy, speak: vi.fn() },
    };

    const controller = new VoiceController({
      questionsConfig,
      audioRecorder: { pause: pauseSpy, start: vi.fn() },
      audioConsent: true,
      onStateChange: (s) => states.push(s),
    });

    controller.state = VOICE_STATES.LISTENING;
    controller._recognition = { abort: abortSpy };

    controller.interruptToManual();

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(controller.getState()).toBe(VOICE_STATES.MANUAL_IDLE);
    expect(states).toContain(VOICE_STATES.MANUAL_IDLE);

    delete globalThis.window;
  });
});
