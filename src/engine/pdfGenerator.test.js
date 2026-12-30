import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generateCheckedPdf } from './pdfGenerator.js';

function buildMockConfigAndPayload() {
  const scale = [
    { value: 1, label: 'Not relevant', shortLabel: 'Not rel.' },
    { value: 2, label: 'Slightly relevant', shortLabel: 'Slightly' },
    { value: 3, label: 'Moderately relevant', shortLabel: 'Moderately' },
    { value: 4, label: 'Highly relevant', shortLabel: 'Highly' },
    { value: 5, label: 'Extremely relevant', shortLabel: 'Extremely' },
  ];

  const makeItems = (start, count) =>
    Array.from({ length: count }, (_, idx) => {
      const n = start + idx;
      const id = `ENV${String(n).padStart(2, '0')}`;
      return {
        id,
        number: n,
        text:
          n % 10 === 0
            ? `Extended parameter description for item ${n}: Lifecycle carbon accounting, Scope 3 upstream supplier emissions, and recycling traceability across the EV battery value chain`
            : `Environmental sustainability parameter ${n} for EV manufacturing`,
        type: 'likert_5',
        required: true,
      };
    });

  const sections = [
    {
      id: 'part1',
      number: 1,
      title: 'ENVIRONMENTAL SUSTAINABILITY QUESTIONNAIRE | PART 1 OF 3',
      description: 'Rate each parameter on the 1-5 relevance scale.',
      items: makeItems(1, 17),
    },
    {
      id: 'part2',
      number: 2,
      title: 'ENVIRONMENTAL SUSTAINABILITY QUESTIONNAIRE | PART 2 OF 3',
      description: 'Rate each parameter on the 1-5 relevance scale.',
      items: makeItems(18, 17),
    },
    {
      id: 'part3',
      number: 3,
      title: 'ENVIRONMENTAL SUSTAINABILITY QUESTIONNAIRE | PART 3 OF 3',
      description: 'Rate each parameter on the 1-5 relevance scale.',
      items: [
        ...makeItems(35, 16),
        { id: 'Q_YN_01', number: 51, text: 'Does your plant hold ISO 14001 certification?', type: 'yes_no', required: false },
        { id: 'Q_TXT_01', number: 52, text: 'Additional priority parameter suggestion', type: 'short_text', required: false },
      ],
    },
  ];

  const questionsConfig = {
    title: 'Assessment of Environmental Sustainability Parameters in the EV Manufacturing Industry',
    shortTitle: 'EV Sustainability FDM Survey',
    subtitle: 'Environmental Pillar | 50 Candidate Parameters | Fuzzy Delphi Method (FDM)',
    version: '1.0',
    instructions: [
      'Please assess each parameter according to its relevance to an environmental sustainability assessment of an EV manufacturing industry.',
      'One box is checked per parameter based on your voice or tap selection.',
      'Evaluate relevance, not the present performance of any particular company.',
      'Please answer all items. You may add a brief comment where clarification is required.',
    ],
    scaleIntro: 'Your expert opinion will be used to screen and validate candidate parameters using the Fuzzy Delphi Method (FDM).',
    scales: {
      likert_5: scale,
      yes_no: [
        { value: 'yes', label: 'Yes', shortLabel: 'Yes' },
        { value: 'no', label: 'No', shortLabel: 'No' },
      ],
    },
    sections,
  };

  const responses = {};
  for (let i = 1; i <= 50; i++) {
    const id = `ENV${String(i).padStart(2, '0')}`;
    const val = ((i - 1) % 5) + 1;
    responses[id] = {
      value: val,
      label: scale[val - 1].label,
      mode: i % 2 === 0 ? 'voice' : 'manual',
      note: i === 5 || i === 23 ? `Expert clarification note for ${id} regarding plant boundary scope.` : '',
      timestamp: '2026-12-30T17:30:00.000Z',
    };
  }
  responses.Q_YN_01 = { value: 'yes', label: 'Yes', mode: 'voice', note: '', timestamp: '2026-12-30T17:35:00.000Z' };
  responses.Q_TXT_01 = { value: 'Battery thermal runaway safety disposal', label: 'Battery thermal runaway safety disposal', mode: 'manual', note: '', timestamp: '2026-12-30T17:36:00.000Z' };

  const surveyPayload = {
    submittedAt: '2026-12-30T17:40:00.000Z',
    consent: { research: true, audio: true, timestamp: '2026-12-30T17:20:00.000Z' },
    profile: {
      name: 'Dr. A. Sharma',
      expertId: 'EXP-07',
      designation: 'Principal Sustainability Engineer',
      organization: 'EV Research Consortium',
      expertise: 'LCA & Battery Circularity',
      experienceYears: 14,
      date: '2026-12-30',
    },
    responses,
    additionalComments: 'Consider separating upstream lithium refining energy intensity from pack assembly metrics.',
    modeSummary: { voiceCount: 26, manualCount: 26 },
  };

  return { surveyPayload, questionsConfig };
}

describe('generateCheckedPdf smoke test', () => {
  it('generates a valid multi-page A4 PDF for 50+ items', async () => {
    const { surveyPayload, questionsConfig } = buildMockConfigAndPayload();
    const { blob, base64, filename } = await generateCheckedPdf(surveyPayload, questionsConfig);

    expect(filename.endsWith('.pdf')).toBe(true);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(10000);
    expect(base64.length).toBeGreaterThan(10000);

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const header = new TextDecoder().decode(bytes.slice(0, 5));
    expect(header).toBe('%PDF-');

    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(4);
  });
});
