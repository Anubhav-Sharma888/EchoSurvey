import { describe, it, expect, vi, afterEach } from 'vitest';
import { validateResponse } from './validator.js';

const EV_SCALE = [
  { value: 1, label: 'Not relevant', shortLabel: 'Not rel.' },
  { value: 2, label: 'Slightly relevant', shortLabel: 'Slightly' },
  { value: 3, label: 'Moderately relevant', shortLabel: 'Moderately' },
  { value: 4, label: 'Highly relevant', shortLabel: 'Highly' },
  { value: 5, label: 'Extremely relevant', shortLabel: 'Extremely' },
];

const CUSTOM_SCALE = [
  { value: 1, label: 'Strongly disagree', shortLabel: 'Disagree' },
  { value: 2, label: 'Somewhat disagree', shortLabel: 'Low' },
  { value: 3, label: 'Neutral', shortLabel: 'Neutral' },
  { value: 4, label: 'Somewhat agree', shortLabel: 'Agree' },
  { value: 5, label: 'Strongly agree', shortLabel: 'Strong' },
];

const LIKERT_Q = {
  id: 'ENV01',
  number: 1,
  text: 'Total energy consumption per unit',
  type: 'likert_5',
  required: true,
};

const YES_NO_Q = {
  id: 'Q_YN',
  number: 2,
  text: 'Does your facility track Scope 2 emissions?',
  type: 'yes_no',
  required: true,
};

const SHORT_TEXT_Q = {
  id: 'Q_TXT',
  number: 3,
  text: 'Briefly describe your plant recycling process',
  type: 'short_text',
  required: false,
};

describe('validateResponse', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('commands', () => {
    it.each([
      ['repeat', 'repeat'],
      ['say again', 'repeat'],
      ['please say that again', 'repeat'],
      ['back', 'back'],
      ['go back', 'back'],
      ['previous', 'back'],
      ['previous question', 'back'],
      ['skip', 'skip'],
      ['skip this', 'skip'],
      ['pause', 'pause'],
      ['stop', 'pause'],
    ])('detects "%s" as command "%s"', async (transcript, expectedCmd) => {
      const res = await validateResponse(transcript, LIKERT_Q, { scale: EV_SCALE });
      expect(res.status).toBe('command');
      expect(res.command).toBe(expectedCmd);
    });
  });

  describe('likert_5 local parsing', () => {
    it('parses digits 1-5', async () => {
      for (const n of [1, 2, 3, 4, 5]) {
        const res = await validateResponse(String(n), LIKERT_Q, { scale: EV_SCALE });
        expect(res.status).toBe('valid');
        expect(res.value).toBe(n);
        expect(res.label).toBe(EV_SCALE[n - 1].label);
      }
    });

    it('parses spoken number words', async () => {
      const words = ['one', 'two', 'three', 'four', 'five'];
      for (let i = 0; i < words.length; i++) {
        const res = await validateResponse(words[i], LIKERT_Q, { scale: EV_SCALE });
        expect(res.status).toBe('valid');
        expect(res.value).toBe(i + 1);
      }
    });

    it('parses STT homophones (won, to, too, tree, for)', async () => {
      expect((await validateResponse('won', LIKERT_Q, { scale: EV_SCALE })).value).toBe(1);
      expect((await validateResponse('to', LIKERT_Q, { scale: EV_SCALE })).value).toBe(2);
      expect((await validateResponse('too', LIKERT_Q, { scale: EV_SCALE })).value).toBe(2);
      expect((await validateResponse('tree', LIKERT_Q, { scale: EV_SCALE })).value).toBe(3);
      expect((await validateResponse('for', LIKERT_Q, { scale: EV_SCALE })).value).toBe(4);
    });

    it('parses default EV relevance labels', async () => {
      expect((await validateResponse('not relevant', LIKERT_Q, { scale: EV_SCALE })).value).toBe(1);
      expect((await validateResponse('slightly', LIKERT_Q, { scale: EV_SCALE })).value).toBe(2);
      expect((await validateResponse('moderately relevant', LIKERT_Q, { scale: EV_SCALE })).value).toBe(3);
      expect((await validateResponse('highly', LIKERT_Q, { scale: EV_SCALE })).value).toBe(4);
      expect((await validateResponse('extremely relevant', LIKERT_Q, { scale: EV_SCALE })).value).toBe(5);
    });

    it('supports dynamic custom options.scale labels', async () => {
      const res1 = await validateResponse('strongly disagree', LIKERT_Q, { scale: CUSTOM_SCALE });
      expect(res1.status).toBe('valid');
      expect(res1.value).toBe(1);
      expect(res1.label).toBe('Strongly disagree');

      const res2 = await validateResponse('neutral', LIKERT_Q, { scale: CUSTOM_SCALE });
      expect(res2.status).toBe('valid');
      expect(res2.value).toBe(3);
      expect(res2.label).toBe('Neutral');

      const res3 = await validateResponse('strongly agree', LIKERT_Q, { scale: CUSTOM_SCALE });
      expect(res3.status).toBe('valid');
      expect(res3.value).toBe(5);
      expect(res3.label).toBe('Strongly agree');
    });

    it('extracts extra commentary into note without confusing "for" in prose', async () => {
      const res = await validateResponse('4, very important for EV battery plants', LIKERT_Q, { scale: EV_SCALE });
      expect(res.status).toBe('valid');
      expect(res.value).toBe(4);
      expect(res.note).toBe('very important for EV battery plants');
    });

    it('returns ambiguous when two conflicting numbers are spoken', async () => {
      const res = await validateResponse('four or five', LIKERT_Q, { scale: EV_SCALE });
      expect(res.status).toBe('ambiguous');
      expect(res.clarificationPrompt).toMatch(/4/);
      expect(res.clarificationPrompt).toMatch(/5/);
    });

    it('returns ambiguous when homophone conflicts with a number', async () => {
      const res = await validateResponse('for or five', LIKERT_Q, { scale: EV_SCALE });
      expect(res.status).toBe('ambiguous');
    });
  });

  describe('yes_no & short_text', () => {
    it.each(['yes', 'yeah', 'yep', 'correct', 'confirm', 'sure'])(
      'maps "%s" to yes',
      async (word) => {
        const res = await validateResponse(word, YES_NO_Q, { scale: [] });
        expect(res.status).toBe('valid');
        expect(res.value).toBe('yes');
        expect(res.label).toBe('Yes');
      }
    );

    it.each(['no', 'nope', 'negative'])(
      'maps "%s" to no',
      async (word) => {
        const res = await validateResponse(word, YES_NO_Q, { scale: [] });
        expect(res.status).toBe('valid');
        expect(res.value).toBe('no');
        expect(res.label).toBe('No');
      }
    );

    it('captures commentary on yes/no responses', async () => {
      const res = await validateResponse('yes, audited annually', YES_NO_Q, { scale: [] });
      expect(res.status).toBe('valid');
      expect(res.value).toBe('yes');
      expect(res.note).toBe('audited annually');
    });

    it('accepts non-empty short_text > 2 chars and rejects very short input', async () => {
      const valid = await validateResponse('Closed-loop hydrometallurgy', SHORT_TEXT_Q, { scale: [] });
      expect(valid.status).toBe('valid');
      expect(valid.value).toBe('Closed-loop hydrometallurgy');

      const invalid = await validateResponse('ok', SHORT_TEXT_Q, { scale: [] });
      expect(invalid.status).toBe('ambiguous');
    });
  });

  describe('Layer 2 optional AI fallback hook', () => {
    it('calls aiFallbackUrl with text/plain and no PII when Layer 1 is ambiguous', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          status: 'valid',
          value: 4,
          label: 'Highly relevant',
          note: 'inferred from context',
        }),
      });

      const res = await validateResponse('definitely leans toward the upper end', LIKERT_Q, {
        scale: EV_SCALE,
        aiFallbackUrl: 'https://script.example/exec',
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://script.example/exec');
      expect(init.headers['Content-Type']).toBe('text/plain;charset=utf-8');
      const sentBody = JSON.parse(init.body);
      expect(sentBody).toEqual({
        action: 'clarify',
        questionText: LIKERT_Q.text,
        questionType: LIKERT_Q.type,
        scale: EV_SCALE,
        transcript: 'definitely leans toward the upper end',
      });

      expect(res.status).toBe('valid');
      expect(res.value).toBe(4);
      expect(res.note).toBe('inferred from context');
    });

    it('falls back gracefully to deterministic local prompt on HTTP 429 or network error', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({}),
      });

      const res429 = await validateResponse('umm maybe somewhat', LIKERT_Q, {
        scale: EV_SCALE,
        aiFallbackUrl: 'https://script.example/exec',
      });
      expect(res429.status).toBe('ambiguous');
      expect(res429.clarificationPrompt.length).toBeGreaterThan(0);

      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network down'));
      const resErr = await validateResponse('umm maybe somewhat', LIKERT_Q, {
        scale: EV_SCALE,
        aiFallbackUrl: 'https://script.example/exec',
      });
      expect(resErr.status).toBe('ambiguous');
      expect(resErr.clarificationPrompt.length).toBeGreaterThan(0);
    });
  });
});
