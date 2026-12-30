import { describe, it, expect } from 'vitest';
import { parseQuestionnaireText, parseDocxContent } from '../documentParser.js';

describe('Universal Questionnaire Document Parser', () => {
  it('parses a Likert-5 academic PDF text with custom scale and sections', () => {
    const samplePdfText = `
      EXPERT QUESTIONNAIRE
      Assessment of Green Logistics Parameters in Urban Delivery
      1. Please assess each parameter according to its relevance.
      Not relevant | Slightly relevant | Moderately relevant | Highly relevant | Extremely relevant
      Section 1: Fleet Operations
      1 Electric van adoption rate
      2 Route optimization software
      Section 2: Packaging
      3 Biodegradable parcel wraps
      4 Reusable delivery crates
      Additional comments / suggested changes (optional)
    `;

    const config = parseQuestionnaireText(samplePdfText, { fileName: 'Green_Logistics.pdf' });

    expect(config.title).toContain('Green Logistics');
    expect(config.scales.likert_5[0].label).toBe('Not relevant');
    expect(config.scales.likert_5[4].label).toBe('Extremely relevant');
    expect(config.sections).toHaveLength(3); // 2 sections + Additional Remarks
    expect(config.sections[0].title).toBe('Fleet Operations');
    expect(config.sections[0].items).toHaveLength(2);
    expect(config.sections[1].title).toBe('Packaging');
    expect(config.sections[1].items[0].text).toBe('Biodegradable parcel wraps');
    expect(config.sections[2].items[0].id).toBe('additional_comments');
  });

  it('parses Word (.docx) HTML tables with Strongly Disagree -> Strongly Agree scale', () => {
    const sampleHtml = `
      <h1>Workplace AI Adoption Survey</h1>
      <p>Strongly Disagree | Disagree | Neutral | Agree | Strongly Agree</p>
      <table>
        <tr><th>No.</th><th>Statement</th><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th></tr>
        <tr><td>1</td><td>AI tools improve my weekly productivity</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td></tr>
        <tr><td>2</td><td>Training resources are sufficient</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td><td>☐</td></tr>
        <tr><td>3</td><td>Do you use AI daily? (Yes/No)</td><td>☐</td><td>☐</td><td></td><td></td><td></td></tr>
      </table>
    `;

    const config = parseDocxContent(
      sampleHtml,
      'Workplace AI Adoption Survey\nStrongly Disagree Disagree Neutral Agree Strongly Agree',
      { fileName: 'Workplace_AI.docx' }
    );

    expect(config.scales.likert_5[0].label).toBe('Strongly Disagree');
    expect(config.scales.likert_5[4].label).toBe('Strongly Agree');
    const items = config.sections[0].items;
    expect(items).toHaveLength(3);
    expect(items[0].text).toBe('AI tools improve my weekly productivity');
    expect(items[2].type).toBe('yes_no');
  });
});
