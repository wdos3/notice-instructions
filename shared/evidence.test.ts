import { describe, expect, it } from 'vitest';
import { fact, demos } from './fixtures';
import { normalizeAnalysis, type Deadline } from './schema';
import { quotationIssue, removeUnquotedYears } from './evidence';

describe('quoted date evidence', () => {
  it('removes unquoted years before judging range order or leap-day validity', () => {
    const input = structuredClone(demos[0].analysis);
    input.deadlines[0].source_quote = '10월~11월';
    input.deadlines[0].display_text = 'October–November';
    input.deadlines[0].calendar = {
      kind: 'range',
      dates: [
        { year: 2027, month: 10, day: null },
        { year: 2026, month: 11, day: null },
      ],
      time_text: null,
      tentative: false,
    };
    const result = normalizeAnalysis(input);
    expect(result.deadlines[0].calendar.dates.map((date) => date.year)).toEqual(
      [null, null],
    );
    expect(result.uncertainties).toContainEqual(
      expect.objectContaining({ field: `Date year: ${input.deadlines[0].id}` }),
    );
    expect(normalizeAnalysis(result)).toEqual(result);
    input.deadlines[0].source_quote = '2월 29일';
    input.deadlines[0].display_text = 'February 29';
    input.deadlines[0].calendar = {
      kind: 'single',
      dates: [{ year: 2025, month: 2, day: 29 }],
      time_text: null,
      tentative: false,
    };
    expect(normalizeAnalysis(input).deadlines[0].calendar.dates[0]).toEqual({
      year: null,
      month: 2,
      day: 29,
    });
    input.deadlines[0].source_quote = '2025년 2월 29일';
    expect(() => normalizeAnalysis(input)).toThrow('calendar date');
  });
  it('withholds indistinguishable alternative graphics after stripping inferred centuries', () => {
    const input = structuredClone(demos[0].analysis);
    const date = input.deadlines[0];
    date.source_quote = '26.10.15 또는 27.10.15';
    date.display_text = 'October 15 in the printed years 26 or 27';
    date.calendar = {
      kind: 'alternatives',
      dates: [
        { year: 2026, month: 10, day: 15 },
        { year: 2027, month: 10, day: 15 },
      ],
      time_text: null,
      tentative: false,
    };
    const result = normalizeAnalysis(input);
    expect(result.deadlines[0]).toMatchObject({
      display_text: date.display_text,
      source_quote: date.source_quote,
      calendar: { kind: 'unknown', dates: [] },
    });
    expect(result.uncertainties).toContainEqual(
      expect.objectContaining({
        field: `Date visual: ${date.id}`,
        reason: expect.stringContaining('could not be distinguished'),
      }),
    );
    expect(normalizeAnalysis(result)).toEqual(result);
  });
  it('does not hide preexisting duplicate alternatives when an unquoted year is removed', () => {
    const input = structuredClone(demos[0].analysis);
    input.deadlines[0].source_quote = '10월 15일';
    input.deadlines[0].calendar = {
      kind: 'alternatives',
      dates: [
        { year: 2026, month: 10, day: 15 },
        { year: 2026, month: 10, day: 15 },
      ],
      time_text: null,
      tentative: false,
    };
    expect(() => normalizeAnalysis(input)).toThrow(
      'duplicate date alternatives',
    );
  });
  it('retains a partially specified range without inventing or erasing either endpoint year', () => {
    const input = structuredClone(demos[0].analysis);
    input.deadlines = [
      {
        ...input.deadlines[0],
        source_quote: '2026.09.14~11.30 (예산 소진 시 종료)',
        display_text:
          'September 14–November 30, 2026; ends if the budget runs out.',
        calendar: {
          kind: 'range',
          dates: [
            { year: 2026, month: 9, day: 14 },
            { year: null, month: 11, day: 30 },
          ],
          time_text: null,
          tentative: false,
        },
      },
    ];
    const result = normalizeAnalysis(input);
    expect(result.deadlines[0]).toEqual(input.deadlines[0]);
    expect(normalizeAnalysis(result)).toEqual(result);
  });
  it('removes an inferred year while retaining dates, time, conditions and the untouched quote', () => {
    const date: Deadline = {
      ...demos[2].analysis.deadlines[0],
      source_quote: '11.19 또는 11.20 오후, 일정 변동 가능',
      display_text: 'November 19 or 20, 2026, afternoon; schedule may change.',
      calendar: {
        kind: 'alternatives',
        dates: [
          { year: 2026, month: 11, day: 19 },
          { year: 2026, month: 11, day: 20 },
        ],
        time_text: 'afternoon',
        tentative: true,
      },
    };
    const original = structuredClone(date);
    const result = removeUnquotedYears(date);
    expect(result.removed).toEqual([2026]);
    expect(result.deadline.calendar.dates.map((item) => item.year)).toEqual([
      null,
      null,
    ]);
    expect(result.deadline.display_text).toBe(
      'November 19 or 20, afternoon; schedule may change.',
    );
    expect(result.deadline.source_quote).toBe(original.source_quote);
    expect(date).toEqual(original);
    expect(removeUnquotedYears(result.deadline).removed).toEqual([]);
  });
  it('keeps full source years, including a single prefix on a printed range', () => {
    const date = structuredClone(demos[0].analysis.deadlines[0]);
    expect(removeUnquotedYears(date)).toEqual({ deadline: date, removed: [] });
  });
  it.each(['10월 중', '26.10월 중', '문의 번호 12026123'])(
    'does not infer a full year from %s',
    (quote) => {
      const date: Deadline = {
        ...demos[2].analysis.deadlines[0],
        source_quote: quote,
        display_text: 'During October 2026',
        calendar: {
          kind: 'month',
          dates: [{ year: 2026, month: 10, day: null }],
          time_text: null,
          tentative: false,
        },
      };
      const checked = removeUnquotedYears(date);
      expect(checked.deadline.calendar.dates[0].year).toBeNull();
      expect(checked.deadline.display_text).toBe('During October');
    },
  );
  it('reformats ISO wording without losing a deadline time or early-ending condition', () => {
    const date: Deadline = {
      ...demos[0].analysis.deadlines[0],
      source_quote: '9.14~9.30 18:00, 예산 소진 시 종료',
      display_text:
        '2026-09-14 to 2026-09-30 at 18:00; ends early if funding runs out.',
    };
    const result = removeUnquotedYears(date);
    expect(result.deadline.display_text).toBe(
      'September 14 to September 30 at 18:00; ends early if funding runs out.',
    );
  });
  it('normalizes year evidence consistently across API and saved reads without duplicate review notes', () => {
    const input = structuredClone(demos[0].analysis);
    input.deadlines[0].source_quote = '8월24일~9월20일 17:00';
    const result = normalizeAnalysis(input);
    expect(
      result.deadlines[0].calendar.dates.every((date) => date.year === null),
    ).toBe(true);
    expect(result.deadlines[0].display_text).not.toContain('2026');
    expect(result.uncertainties).toContainEqual(
      expect.objectContaining({ field: `Date year: ${input.deadlines[0].id}` }),
    );
    expect(normalizeAnalysis(result)).toEqual(result);
  });
});

describe('quotation completeness', () => {
  it('withholds a year inferred in an action or fact without treating a monetary amount as a year', () => {
    expect(
      quotationIssue({
        source_quotes: ['11.19 면접'],
        instruction: 'Attend on November 19, 2026.',
      }),
    ).toContain('year absent');
    expect(
      quotationIssue(fact('Valid as of September 30, 2026.', '기준일 26.9.30')),
    ).toContain('year absent');
    expect(quotationIssue(fact('Receive KRW 2000.', '2천원 지급'))).toBeNull();
    expect(
      quotationIssue(
        fact('Valid as of September 30, 2026.', '기준일 2026.9.30'),
      ),
    ).toBeNull();
  });
  const score = {
    ...fact(
      'Meet any one score.',
      'TOEIC 800 이상\nTEPS 309 이상\nFLEX 2B 이상',
    ),
    visual: {
      kind: 'thresholds' as const,
      match: 'any' as const,
      items: [
        {
          label: 'TOEIC',
          value: 800,
          unit: 'points',
          operator: 'minimum' as const,
        },
        {
          label: 'TEPS',
          value: 309,
          unit: 'points',
          operator: 'minimum' as const,
        },
        {
          label: 'FLEX',
          value: '2B',
          unit: 'level',
          operator: 'minimum' as const,
        },
      ],
    },
  };
  it('accepts complete score-table evidence with original line breaks and literal levels', () => {
    expect(quotationIssue(score)).toBeNull();
  });
  it('withholds confidence in a score table quoted only by its heading', () => {
    const input = structuredClone(demos[0].analysis);
    input.eligibility = [
      { ...score, source_quote: '아래 어학성적 중 하나 이상 취득한 자' },
    ];
    const result = normalizeAnalysis(input);
    expect(result.eligibility[0].certainty).toBe('uncertain');
    expect(result.eligibility[0].text).toBe(score.text);
    expect(result.uncertainties).toContainEqual(
      expect.objectContaining({
        reason: expect.stringContaining('every score-table label and value'),
      }),
    );
  });
  it.each(['앞부분 ... 뒷부분', '앞부분 … 뒷부분'])(
    'flags an ellipsized quote without inventing its missing words: %s',
    (quote) => {
      const input = structuredClone(demos[0].analysis);
      input.additional_information = [
        fact('This reading is incomplete.', quote),
      ];
      const result = normalizeAnalysis(input);
      expect(result.additional_information[0]).toMatchObject({
        certainty: 'uncertain',
        source_quote: quote,
      });
      expect(normalizeAnalysis(result)).toEqual(result);
    },
  );
});
