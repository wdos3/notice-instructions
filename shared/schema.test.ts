import { describe, expect, it } from 'vitest';
import {
  analysisSchema,
  confirmed,
  normalizeAnalysis,
  resultSchema,
} from './schema';
import { demos } from './fixtures';

describe('structured document output', () => {
  it('validates three distinct Korean-source synthetic document types', () => {
    for (const demo of demos) {
      expect(analysisSchema.safeParse(demo.analysis).success).toBe(true);
      expect(demo.analysis.language.detected).toBe('ko');
      expect(demo.analysis.action_flow[0].source_quotes[0]).toMatch(/[가-힣]/);
    }
  });
  it.each([
    null,
    'not JSON',
    {},
    { ...demos[0].analysis, eligibility: ['invented fact'] },
    { ...demos[0].analysis, html: '<script />' },
  ])('rejects malformed or ungrounded output %j', (input) => {
    expect(analysisSchema.safeParse(input).success).toBe(false);
  });
  it('represents absent sections with empty arrays and null contacts', () => {
    expect(demos[2].analysis.documents_required).toEqual([]);
    expect(demos[2].analysis.contact.phone).toBeNull();
  });
  it('preserves uncertainty without turning a guess into a confirmed deadline', () => {
    const result = normalizeAnalysis(demos[1].analysis);
    expect(confirmed(result.deadlines)).toEqual([]);
    expect(result.deadlines[0].end).toBeNull();
    expect(result.uncertainties).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'Deadline: Application deadline',
          reason: expect.stringContaining('glare'),
        }),
      ]),
    );
  });
  it('deduplicates generated warnings across normalization passes', () => {
    const normalized = normalizeAnalysis(demos[1].analysis);
    expect(normalizeAnalysis(normalized)).toEqual(normalized);
  });
  it('downgrades contradictory confirmed fields carrying an uncertainty reason', () => {
    const input = structuredClone(demos[0].analysis);
    input.eligibility[0].reason = 'The last line is hard to read.';
    const result = normalizeAnalysis(input);
    expect(confirmed(result.eligibility)).toEqual([]);
    expect(result.uncertainties).toHaveLength(1);
  });
  it('keeps bounded long titles and multiple evidence excerpts usable when uncertain', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_flow[0].title = 'A'.repeat(160);
    input.action_flow[0].certainty = 'uncertain';
    input.action_flow[0].source_quotes = ['B'.repeat(1600), 'C'.repeat(1600)];
    expect(normalizeAnalysis(input).uncertainties[0].field.length).toBe(160);
    expect(normalizeAnalysis(input).action_flow[0].source_quotes).toHaveLength(
      2,
    );
  });
  it('normalizes order without mutating the input', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_flow[0].step = 12;
    expect(normalizeAnalysis(input).action_flow[0].step).toBe(1);
    expect(input.action_flow[0].step).toBe(12);
  });
  it('accepts long readable text within bounds and rejects unbounded output', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_flow[0].instruction = 'A'.repeat(1500);
    expect(analysisSchema.safeParse(input).success).toBe(true);
    input.action_flow[0].instruction += 'A'.repeat(101);
    expect(analysisSchema.safeParse(input).success).toBe(false);
  });
  it.each(['2026-02-31', '2026-13-01', '2026-00-00'])(
    'rejects invalid calendar date %s',
    (end) => {
      const input = structuredClone(demos[0].analysis);
      input.deadlines[0].start = null;
      input.deadlines[0].end = end;
      expect(() => normalizeAnalysis(input)).toThrow();
    },
  );
  it('rejects reversed ranges and non-ISO normalized dates', () => {
    const input = structuredClone(demos[0].analysis);
    input.deadlines[0].start = '2026-09-21';
    expect(() => normalizeAnalysis(input)).toThrow('reversed');
    input.deadlines[0].end = 'September 20';
    expect(analysisSchema.safeParse(input).success).toBe(false);
  });
  it('requires the API synthetic label and validated debug metadata', () => {
    expect(
      resultSchema.safeParse({ analysis: demos[0].analysis, debug: null })
        .success,
    ).toBe(false);
    expect(
      resultSchema.safeParse({
        analysis: demos[0].analysis,
        debug: null,
        synthetic: true,
      }).success,
    ).toBe(true);
  });
});
