import { describe, expect, it } from 'vitest';
import {
  analysisSchema,
  confirmed,
  normalizeAnalysis,
  parseSavedResult,
  resultSchema,
} from './schema';
import { demos } from './fixtures';

function legacyResult() {
  const result = {
    analysis: structuredClone(demos[1].analysis),
    debug: null,
    synthetic: true,
  };
  Reflect.deleteProperty(result.analysis, 'locations');
  Reflect.deleteProperty(result.analysis, 'action_groups');
  Reflect.deleteProperty(result.analysis, 'action_links');
  result.analysis.action_flow.forEach((action) =>
    Reflect.deleteProperty(action, 'group_id'),
  );
  return result;
}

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
    expect(demos[0].analysis.locations).toEqual([]);
    expect(demos[2].analysis.locations).toEqual([
      expect.objectContaining({
        label: 'Welcome session',
        text: 'Student Hall, Room 201',
        source_quote: '장소: 학생회관 201호',
      }),
    ]);
    expect(demos[2].analysis.additional_information).toEqual([]);
  });
  it.each(['locations', 'action_groups', 'group_id', 'action_links'])(
    'requires the current %s field on live output',
    (field) => {
      const input = structuredClone(demos[0].analysis);
      Reflect.deleteProperty(
        field === 'group_id' ? input.action_flow[0] : input,
        field,
      );
      expect(analysisSchema.safeParse(input).success).toBe(false);
    },
  );
  it('rejects duplicate group identifiers and references to missing groups', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_groups.push({ ...input.action_groups[0] });
    expect(() => normalizeAnalysis(input)).toThrow('duplicate');
    input.action_groups.pop();
    input.action_flow[0].group_id = 'missing';
    expect(() => normalizeAnalysis(input)).toThrow('unknown action group');
  });
  it('preserves independent and ungrouped actions without inventing an order or group', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_groups[0].relationship = 'independent';
    input.action_flow[1].group_id = null;
    input.action_flow[0].step = 17;
    input.action_links
      .filter((link) => link.step === 1)
      .forEach((link) => {
        link.step = 17;
      });
    const normalized = normalizeAnalysis(input);
    expect(normalized.action_groups).toEqual(input.action_groups);
    expect(normalized.action_flow.map((action) => action.title)).toEqual(
      input.action_flow.map((action) => action.title),
    );
    expect(normalized.action_flow[1].group_id).toBeNull();
    expect(normalized.action_flow[0].step).toBe(1);
    expect(input.action_flow[0].step).toBe(17);
  });
  it('normalizes uncertain venue evidence without inferring a venue from contact details', () => {
    const input = structuredClone(demos[2].analysis);
    input.locations[0].reason = 'The room number is partly obscured.';
    const normalized = normalizeAnalysis(input);
    expect(normalized.locations[0].certainty).toBe('uncertain');
    expect(normalized.uncertainties).toContainEqual({
      field: 'Location: Welcome session',
      reason: 'The room number is partly obscured.',
      source_quote: '장소: 학생회관 201호',
    });
    expect(normalizeAnalysis(normalized)).toEqual(normalized);
    expect(normalizeAnalysis(demos[0].analysis).locations).toEqual([]);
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
    input.action_links
      .filter((link) => link.step === 1)
      .forEach((link) => {
        link.step = 12;
      });
    expect(normalizeAnalysis(input).action_flow[0].step).toBe(1);
    expect(input.action_flow[0].step).toBe(12);
  });
  it('remaps context using original unique step identifiers rather than array positions', () => {
    const input = structuredClone(demos[2].analysis);
    input.action_flow[0].step = 9;
    input.action_flow[1].step = 4;
    input.action_links.forEach((link) => {
      link.step = link.step === 1 ? 9 : 4;
    });
    const normalized = normalizeAnalysis(input);
    expect(normalized.action_flow.map((action) => action.step)).toEqual([1, 2]);
    expect(normalized.action_links.map((link) => link.step)).toEqual([1, 2, 2]);
    expect(input.action_links.map((link) => link.step)).toEqual([9, 4, 4]);
    expect(normalizeAnalysis(normalized)).toEqual(normalized);
  });
  it.each([
    'duplicate-step',
    'unknown-step',
    'unknown-index',
    'duplicate-link',
  ])('rejects ambiguous or broken %s context references', (issue) => {
    const input = structuredClone(demos[2].analysis);
    if (issue === 'duplicate-step')
      input.action_flow[1].step = input.action_flow[0].step;
    if (issue === 'unknown-step') input.action_links[0].step = 30;
    if (issue === 'unknown-index') input.action_links[0].index = 30;
    if (issue === 'duplicate-link')
      input.action_links.push({ ...input.action_links[0] });
    expect(() => normalizeAnalysis(input)).toThrow();
  });
  it('requires relationship evidence, an allowed target section, and a nonnegative integer index', () => {
    const input = structuredClone(demos[2].analysis);
    for (const source_quote of ['', '  ']) {
      expect(
        analysisSchema.safeParse({
          ...input,
          action_links: [{ ...input.action_links[0], source_quote }],
        }).success,
      ).toBe(false);
    }
    expect(
      analysisSchema.safeParse({
        ...input,
        action_links: [{ ...input.action_links[0], section: 'contact' }],
      }).success,
    ).toBe(false);
    for (const index of [-1, 0.5])
      expect(
        analysisSchema.safeParse({
          ...input,
          action_links: [{ ...input.action_links[0], index }],
        }).success,
      ).toBe(false);
  });
  it('preserves and exposes uncertain relationships without changing endpoint facts', () => {
    const input = structuredClone(demos[2].analysis);
    input.action_links[0].reason = 'The date may refer to another activity.';
    const normalized = normalizeAnalysis(input);
    expect(normalized.action_links[0].certainty).toBe('uncertain');
    expect(normalized.action_flow[0].certainty).toBe('confirmed');
    expect(normalized.deadlines[0].certainty).toBe('confirmed');
    expect(normalized.uncertainties).toContainEqual({
      field: 'Action context: Step 1, deadlines 1',
      reason: input.action_links[0].reason,
      source_quote: input.action_links[0].source_quote,
    });
    expect(normalizeAnalysis(normalized)).toEqual(normalized);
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

describe('persisted result migration', () => {
  it('reads only the exact legacy shape and preserves evidence, dates, and uncertainty', () => {
    const legacy = legacyResult();
    legacy.analysis.additional_information = [
      {
        text: 'Old venue information',
        source_quote: '장소: 학생회관 201호',
        certainty: 'confirmed',
        reason: null,
      },
    ];
    const migrated = parseSavedResult(legacy);
    expect(resultSchema.safeParse(legacy).success).toBe(false);
    expect(migrated.analysis.locations).toEqual([]);
    expect(migrated.analysis.action_groups).toEqual([]);
    expect(migrated.analysis.action_links).toEqual([]);
    expect(
      migrated.analysis.action_flow.every((action) => action.group_id === null),
    ).toBe(true);
    expect(
      migrated.analysis.action_flow.map((action) => action.source_quotes),
    ).toEqual(
      legacy.analysis.action_flow.map((action) => action.source_quotes),
    );
    expect(migrated.analysis.deadlines).toEqual(legacy.analysis.deadlines);
    expect(migrated.analysis.uncertainties).toEqual(
      legacy.analysis.uncertainties,
    );
    expect(migrated.analysis.additional_information).toEqual(
      legacy.analysis.additional_information,
    );
    expect(Reflect.has(legacy.analysis, 'locations')).toBe(false);
  });
  it('accepts current results without changing supported group membership', () => {
    const current = {
      analysis: demos[2].analysis,
      debug: null,
      synthetic: true,
    };
    expect(parseSavedResult(current)).toEqual(current);
  });
  it('reads the exact question-template shape without inventing supporting links', () => {
    const previous = {
      analysis: structuredClone(demos[2].analysis),
      debug: null,
      synthetic: true,
    };
    Reflect.deleteProperty(previous.analysis, 'action_links');
    const migrated = parseSavedResult(previous);
    expect(migrated.analysis.action_links).toEqual([]);
    expect(migrated.analysis.action_groups).toEqual(
      previous.analysis.action_groups,
    );
    expect(migrated.analysis.locations).toEqual(previous.analysis.locations);
    expect(migrated.analysis.action_flow).toEqual(
      previous.analysis.action_flow,
    );
    expect(resultSchema.safeParse(previous).success).toBe(false);
  });
  it.each([
    'locations',
    'action_groups',
    'group_id',
    'action_links',
    'unexpected',
  ])('rejects a mixed legacy shape containing %s', (field) => {
    const legacy = legacyResult();
    Reflect.set(
      field === 'group_id' ? legacy.analysis.action_flow[0] : legacy.analysis,
      field,
      field === 'group_id' ? null : [],
    );
    expect(() => parseSavedResult(legacy)).toThrow();
  });
  it('rejects damaged legacy values and semantic errors in current results', () => {
    const legacy = legacyResult();
    legacy.analysis.deadlines[0].end = '2026-02-31';
    expect(() => parseSavedResult(legacy)).toThrow();
    const current = {
      analysis: structuredClone(demos[0].analysis),
      debug: null,
      synthetic: true,
    };
    current.analysis.action_flow[0].group_id = 'unknown';
    expect(() => parseSavedResult(current)).toThrow('unknown action group');
  });
});
