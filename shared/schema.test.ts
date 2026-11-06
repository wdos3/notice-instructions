import { describe, expect, it } from 'vitest';
import {
  analysisSchema,
  confirmed,
  getLinkedFact,
  normalizeAnalysis,
  parseSavedResult,
  resultSchema,
  type Analysis,
} from './schema';
import { demos, fact } from './fixtures';

function oldResult(version: 'published' | 'template' | 'legacy' = 'published') {
  const current = structuredClone(demos[2].analysis);
  const removeFactFields = <
    T extends { id: string; stage: string | null; visual: unknown },
  >(
    item: T,
  ) => {
    return Object.fromEntries(
      Object.entries(item).filter(
        ([key]) => !['id', 'stage', 'visual'].includes(key),
      ),
    );
  };
  const old = {
    ...current,
    action_flow: current.action_flow.map(
      ({
        id: _id,
        participation: _participation,
        condition: _condition,
        stage: _stage,
        attach_to_action_id: _attach,
        attachment_source_quote: _attachmentQuote,
        ...value
      }) => value,
    ),
    deadlines: current.deadlines.map(
      ({ id: _id, calendar: _calendar, ...value }, index) => ({
        ...value,
        start: null,
        end: index === 0 ? '2026-10-08' : '2026-10-12',
      }),
    ),
    action_links: current.action_links.map(
      ({ action_id, fact_id, ...value }) => {
        if (value.section === 'contact')
          throw new Error('This fixture has no published contact links.');
        return {
          ...value,
          step: current.action_flow.find((action) => action.id === action_id)!
            .step,
          index: current[value.section].findIndex(
            (item) => item.id === fact_id,
          ),
        };
      },
    ),
    locations: current.locations.map(removeFactFields),
    eligibility: current.eligibility.map(removeFactFields),
    requirements: current.requirements.map(removeFactFields),
    documents_required: current.documents_required.map(removeFactFields),
    benefits: current.benefits.map(removeFactFields),
    warnings: current.warnings.map(removeFactFields),
    additional_information:
      current.additional_information.map(removeFactFields),
    extracted_information: current.extracted_information.map(removeFactFields),
    contact: Object.fromEntries(
      Object.entries(current.contact)
        .filter(([key]) => key !== 'method')
        .map(([key, item]) => [key, item ? removeFactFields(item) : null]),
    ),
  };
  Reflect.deleteProperty(old, 'priority_signals');
  if (version !== 'published') Reflect.deleteProperty(old, 'action_links');
  if (version === 'legacy') {
    Reflect.deleteProperty(old, 'locations');
    Reflect.deleteProperty(old, 'action_groups');
    old.action_flow.forEach((action) =>
      Reflect.deleteProperty(action, 'group_id'),
    );
  }
  return { analysis: old, debug: null, synthetic: true };
}

function emptyAnalysis(): Analysis {
  const result = structuredClone(demos[2].analysis);
  result.action_flow = [];
  result.action_links = [];
  result.action_groups = [];
  result.priority_signals = [];
  result.deadlines = [];
  result.locations = [];
  result.eligibility = [];
  result.requirements = [];
  result.documents_required = [];
  result.benefits = [];
  result.warnings = [];
  result.contact = {
    department: null,
    phone: null,
    email: null,
    website: null,
    method: null,
  };
  result.uncertainties = [];
  return result;
}

describe('strict live document output', () => {
  it('requires importance signals in live output but adapts the exact previously deployed saved shape conservatively', () => {
    const old = {
      analysis: structuredClone(demos[0].analysis),
      debug: null,
      synthetic: false,
    };
    Reflect.deleteProperty(old.analysis, 'priority_signals');
    expect(analysisSchema.safeParse(old.analysis).success).toBe(false);
    expect(parseSavedResult(old).analysis.priority_signals).toEqual([]);
    expect(parseSavedResult(old).analysis.action_flow).toEqual(
      demos[0].analysis.action_flow,
    );
    expect(() =>
      parseSavedResult({
        ...old,
        analysis: { ...old.analysis, priority_signals: null },
      }),
    ).toThrow();
  });

  it.each(['missing', 'duplicate', 'empty'] as const)(
    'withholds %s importance references and preserves independent facts',
    (kind) => {
      const input = structuredClone(demos[0].analysis);
      input.priority_signals = [
        {
          kind: 'background',
          fact_ids:
            kind === 'missing'
              ? ['missing']
              : kind === 'duplicate'
                ? [input.eligibility[0].id, input.eligibility[0].id]
                : [],
          action_ids: [],
          source_quote: '참고 사항',
          certainty: 'confirmed',
          reason: null,
        },
      ];
      const output = normalizeAnalysis(input);
      expect(output.priority_signals).toEqual([]);
      expect(output.eligibility).toEqual(input.eligibility);
      expect(
        output.uncertainties.some(
          (item) => item.field === 'Importance evidence: background',
        ),
      ).toBe(true);
    },
  );

  it('downgrades blank importance evidence and evidence referencing uncertain facts', () => {
    const input = structuredClone(demos[0].analysis);
    input.eligibility[0].certainty = 'uncertain';
    input.priority_signals = [
      {
        kind: 'obligation',
        fact_ids: [input.eligibility[0].id],
        action_ids: [],
        source_quote: '  ',
        certainty: 'confirmed',
        reason: null,
      },
    ];
    const output = normalizeAnalysis(input);
    expect(output.priority_signals[0]).toMatchObject({
      certainty: 'uncertain',
    });
    expect(
      output.uncertainties.some(
        (item) => item.field === 'Importance evidence: obligation',
      ),
    ).toBe(true);
  });
  it('represents a support method without requiring invented office, phone, or URL details', () => {
    const input = emptyAnalysis();
    input.contact.method = fact(
      'Ask questions through the recruitment Q&A board.',
      '문의방법: 채용 홈페이지 Q&A 게시판',
    );
    expect(normalizeAnalysis(input).contact.method).toEqual(
      input.contact.method,
    );
    expect(normalizeAnalysis(input).contact.website).toBeNull();
  });
  it('rejects whitespace reader text while retaining the evidence downgrade path', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_flow[0].instruction = '  ';
    expect(analysisSchema.safeParse(input).success).toBe(false);
    input.action_flow[0].instruction = 'Apply';
    input.deadlines[0].source_quote = '  ';
    expect(normalizeAnalysis(input).deadlines[0].certainty).toBe('uncertain');
  });
  it('validates three Korean source examples and never changes the input', () => {
    for (const demo of demos) {
      const input = structuredClone(demo.analysis);
      expect(analysisSchema.safeParse(input).success).toBe(true);
      expect(input.language.detected).toBe('ko');
      expect(normalizeAnalysis(input)).toEqual(input);
      expect(input.action_flow[0].source_quotes[0]).toMatch(/[가-힣]/);
    }
  });
  it.each([
    null,
    'not JSON',
    {},
    { ...demos[0].analysis, html: '<script/>' },
    { ...demos[0].analysis, eligibility: ['invented'] },
  ])('rejects malformed result %j', (input) =>
    expect(analysisSchema.safeParse(input).success).toBe(false),
  );
  it('represents genuinely absent sections with empty arrays and null contact', () =>
    expect(normalizeAnalysis(emptyAnalysis())).toEqual(emptyAnalysis()));
  it.each([
    'locations',
    'action_groups',
    'action_links',
    'priority_signals',
    'id',
    'participation',
    'calendar',
    'visual',
  ])('rejects incomplete live %s field', (field) => {
    const input = structuredClone(demos[0].analysis);
    const target =
      field === 'id' || field === 'participation'
        ? input.action_flow[0]
        : field === 'calendar'
          ? input.deadlines[0]
          : field === 'visual'
            ? input.eligibility[0]
            : input;
    Reflect.deleteProperty(target, field);
    expect(analysisSchema.safeParse(input).success).toBe(false);
  });
  it.each(['deadline', 'fact', 'contact', 'action', 'link'])(
    'downgrades an unsupported %s while keeping reliable facts',
    (kind) => {
      const input = structuredClone(demos[0].analysis);
      const item =
        kind === 'deadline'
          ? input.deadlines[0]
          : kind === 'fact'
            ? input.eligibility[0]
            : kind === 'contact'
              ? input.contact.department!
              : kind === 'action'
                ? input.action_flow[0]
                : input.action_links[0];
      if ('source_quotes' in item) item.source_quotes = ['', '  '];
      else item.source_quote = '  ';
      const result = normalizeAnalysis(input);
      const normalized =
        kind === 'deadline'
          ? result.deadlines[0]
          : kind === 'fact'
            ? result.eligibility[0]
            : kind === 'contact'
              ? result.contact.department!
              : kind === 'action'
                ? result.action_flow[0]
                : result.action_links[0];
      expect(normalized.certainty).toBe('uncertain');
      expect(confirmed(result.benefits)).toHaveLength(1);
      expect(
        result.uncertainties.some((entry) =>
          entry.reason.includes('No readable source'),
        ),
      ).toBe(true);
      expect(normalizeAnalysis(result)).toEqual(result);
      expect(item.certainty).toBe('confirmed');
    },
  );
  it('accepts exact empty evidence only as an explicitly surfaced uncertainty', () => {
    const input = structuredClone(demos[2].analysis);
    input.deadlines[0].source_quote = '';
    expect(normalizeAnalysis(input).deadlines[0].certainty).toBe('uncertain');
  });
  it('downgrades contradictory confirmed facts with a reason', () => {
    const input = structuredClone(demos[0].analysis);
    input.eligibility[0].reason = 'The final character is blurry.';
    expect(normalizeAnalysis(input).eligibility[0].certainty).toBe('uncertain');
  });
  it('preserves stable associations when fact order and step numbering change', () => {
    const input = structuredClone(demos[2].analysis);
    input.deadlines.reverse();
    input.action_flow[0].step = 17;
    input.action_flow[1].step = 12;
    const result = normalizeAnalysis(input);
    expect(getLinkedFact(result, result.action_links[0])?.id).toBe(
      'event-registration',
    );
    expect(result.action_flow.map((action) => action.step)).toEqual([1, 2]);
    expect(result.action_links).toEqual(input.action_links);
  });
  it.each([
    'duplicate-action',
    'duplicate-fact',
    'duplicate-group',
    'unknown-group',
    'duplicate-link',
  ])('rejects broken %s references', (issue) => {
    const input = structuredClone(demos[0].analysis);
    if (issue === 'duplicate-action')
      input.action_flow[1].id = input.action_flow[0].id;
    if (issue === 'duplicate-fact')
      input.benefits[0].id = input.eligibility[0].id;
    if (issue === 'duplicate-group')
      input.action_groups.push({ ...input.action_groups[0] });
    if (issue === 'unknown-group') input.action_flow[0].group_id = 'unknown';
    if (issue === 'unknown-action') input.action_links[0].action_id = 'unknown';
    if (issue === 'unknown-fact') input.action_links[0].fact_id = 'unknown';
    if (issue === 'wrong-section') input.action_links[0].section = 'deadlines';
    if (issue === 'duplicate-link')
      input.action_links.push({ ...input.action_links[0] });
    expect(() => normalizeAnalysis(input)).toThrow();
  });
  it.each(['unknown-action', 'unknown-fact', 'wrong-section'])(
    'withholds a broken %s connection while preserving supported facts',
    (issue) => {
      const input = structuredClone(demos[0].analysis);
      if (issue === 'unknown-action')
        input.action_links[0].action_id = 'unknown';
      if (issue === 'unknown-fact') input.action_links[0].fact_id = 'unknown';
      if (issue === 'wrong-section')
        input.action_links[0].section = 'deadlines';
      const result = normalizeAnalysis(input);
      expect(result.action_links).toHaveLength(input.action_links.length - 1);
      expect(result.eligibility).toEqual(input.eligibility);
      expect(
        result.uncertainties.some((item) => item.reason.includes('not shown')),
      ).toBe(true);
      expect(normalizeAnalysis(result)).toEqual(result);
    },
  );
  it('requires conditional actions to name their condition and leaves optional acts unsequenced by contract', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_flow[2].participation = 'conditional';
    expect(() => normalizeAnalysis(input)).toThrow('condition');
    input.action_flow[2].condition = 'If selected';
    input.action_flow[2].source_quotes = ['선정된 팀 제출'];
    input.action_flow[2].stage = 'After selection';
    input.action_flow[1].participation = 'optional';
    expect(normalizeAnalysis(input).action_flow[2]).toMatchObject({
      condition: 'If selected',
      stage: 'After selection',
    });
  });
  it('renumbers duplicate display steps without changing stable IDs or relationships', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_flow.forEach((action) => {
      action.step = 1;
    });
    const result = normalizeAnalysis(input);
    expect(result.action_flow.map((action) => action.step)).toEqual([
      1, 2, 3, 4,
    ]);
    expect(result.action_flow.map((action) => action.id)).toEqual(
      input.action_flow.map((action) => action.id),
    );
    expect(result.action_links).toEqual(input.action_links);
    expect(normalizeAnalysis(result)).toEqual(result);
  });
  it('preserves a source-stated prerequisite on an optional action', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_flow[0].participation = 'optional';
    input.action_flow[0].condition = 'After visiting a participating store';
    input.action_flow[0].source_quotes = ['업소 이용 후 만족도 조사 참여 시'];
    const result = normalizeAnalysis(input);
    expect(result.action_flow[0]).toMatchObject({
      participation: 'optional',
      condition: input.action_flow[0].condition,
      source_quotes: input.action_flow[0].source_quotes,
    });
    expect(normalizeAnalysis(result)).toEqual(result);
  });
  it('preserves alternatives as choices rather than a sequence', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_groups[0].relationship = 'alternatives';
    expect(normalizeAnalysis(input).action_groups[0].relationship).toBe(
      'alternatives',
    );
  });
  it('allows long content within bounds without silently truncating it', () => {
    const input = structuredClone(demos[0].analysis);
    input.action_flow[0].instruction = 'A'.repeat(1500);
    expect(normalizeAnalysis(input).action_flow[0].instruction).toHaveLength(
      1500,
    );
    input.action_flow[0].instruction += 'A'.repeat(101);
    expect(() => normalizeAnalysis(input)).toThrow();
  });
  it('requires API synthetic labeling', () =>
    expect(
      resultSchema.safeParse({ analysis: demos[0].analysis, debug: null })
        .success,
    ).toBe(false));
});

describe('narrow printed role normalization', () => {
  it.each([
    '문의방법: 채용 홈페이지 Q&A 게시판',
    '문의 처 : 채용 Q&A',
    ' 문의방법\nQ&A 게시판',
  ])('places explicitly labeled questions/support in How for %s', (quote) => {
    const input = structuredClone(demos[0].analysis);
    const item = fact('Ask in the recruitment Q&A board.', quote);
    input.requirements.push(item);
    input.action_links.push({
      action_id: input.action_flow[3].id,
      fact_id: item.id,
      section: 'requirements',
      source_quote: quote,
      certainty: 'confirmed',
      reason: null,
    });
    const result = normalizeAnalysis(input);
    expect(result.contact.method).toEqual(item);
    expect(result.requirements.some((fact) => fact.id === item.id)).toBe(false);
    expect(result.action_links.at(-1)?.section).toBe('contact');
    expect(getLinkedFact(result, result.action_links.at(-1)!)).toEqual(item);
    expect(normalizeAnalysis(result)).toEqual(result);
  });
  it('places an explicitly printed workplace in Where while preserving text, uncertainty, and existing references', () => {
    const input = structuredClone(demos[0].analysis);
    const item = fact(
      'Seoul office; district unclear.',
      '근무 장소: 서울 [구 이름 가림]',
    );
    item.reason = 'The district name is covered.';
    input.requirements.push(item);
    input.action_links.push({
      action_id: input.action_flow[3].id,
      fact_id: item.id,
      section: 'requirements',
      source_quote: item.source_quote,
      certainty: 'confirmed',
      reason: null,
    });
    const result = normalizeAnalysis(input);
    expect(result.locations[0]).toMatchObject({
      ...item,
      label: 'Work location',
      certainty: 'uncertain',
    });
    expect(result.action_links.at(-1)).toMatchObject({
      section: 'locations',
      fact_id: item.id,
      certainty: 'uncertain',
    });
    expect(result.requirements.some((fact) => fact.id === item.id)).toBe(false);
  });
  it('moves supplemental labeled facts without guessing locations or contact methods from English prose', () => {
    const input = emptyAnalysis();
    const location = fact('Office: Seoul', '근무장소: 서울');
    const support = fact('Questions via Q&A', '문의방법: Q&A');
    const unrelated = fact(
      'Ask the office about workplace arrangements.',
      '추가 안내: 사무실 문의',
    );
    input.additional_information = [location, support, unrelated];
    const result = normalizeAnalysis(input);
    expect(result.locations[0].id).toBe(location.id);
    expect(result.contact.method?.id).toBe(support.id);
    expect(result.additional_information).toEqual([unrelated]);
    expect(result.contact.website).toBeNull();
  });
  it('does not overwrite existing canonical contact information or reclassify a quoted label occurring mid-sentence', () => {
    const input = emptyAnalysis();
    input.contact.method = fact('Existing Q&A method', '문의방법: 안내 게시판');
    const other = fact('Other support option', '문의처: 학생지원팀');
    const middle = fact(
      'A sentence mentioning the workplace',
      '지원 조건: 근무장소 확인',
    );
    input.additional_information = [other, middle];
    expect(normalizeAnalysis(input).additional_information).toEqual([
      other,
      middle,
    ]);
    expect(normalizeAnalysis(input).contact.method).toEqual(
      input.contact.method,
    );
  });
});

describe('typed dates and numeric constraints', () => {
  it('preserves literal alphanumeric grade thresholds without converting them into numeric scores', () => {
    const input = emptyAnalysis();
    const item = fact(
      'Any one: FLEX grade 2B or OPIc IM3 or higher.',
      'FLEX 2B 이상 또는 OPIc IM3 이상',
    );
    item.visual = {
      kind: 'thresholds',
      match: 'any',
      items: [
        { label: 'FLEX', value: '2B', unit: 'grade', operator: 'minimum' },
        { label: 'OPIc', value: 'IM3', unit: 'level', operator: 'minimum' },
      ],
    };
    input.eligibility = [item];
    expect(normalizeAnalysis(input).eligibility[0].visual).toEqual(item.visual);
    item.visual.items[0].value = '  ';
    expect(() => normalizeAnalysis(input)).toThrow();
  });
  it('withholds zero recruitment headcounts from 0명 placeholders while keeping other facts', () => {
    const input = structuredClone(demos[0].analysis);
    const item = fact('0 positions', '일반직 채용 인원: 0명');
    item.visual = {
      kind: 'quantity',
      minimum: 0,
      maximum: 0,
      bound: 'exact',
      unit: 'positions',
    };
    input.additional_information = [item];
    const result = normalizeAnalysis(input);
    expect(result.additional_information[0].certainty).toBe('uncertain');
    expect(
      result.uncertainties.some((entry) =>
        entry.reason.includes('placeholder'),
      ),
    ).toBe(true);
    expect(result.action_flow[0].certainty).toBe('confirmed');
    expect(normalizeAnalysis(result)).toEqual(result);
  });
  it('does not reinterpret genuine zero fees or non-recruitment counts', () => {
    const input = structuredClone(demos[2].analysis);
    const item = fact('0 participants attended', '참석 인원: 0명');
    item.visual = {
      kind: 'quantity',
      minimum: 0,
      maximum: 0,
      bound: 'exact',
      unit: 'people',
    };
    input.additional_information = [item];
    expect(normalizeAnalysis(input).additional_information[0].certainty).toBe(
      'confirmed',
    );
    input.document.document_type = 'Recruitment';
    item.visual.unit = 'KRW';
    item.text = '0 KRW application fee';
    item.source_quote = '신청비: 0원';
    expect(normalizeAnalysis(input).additional_information[0].certainty).toBe(
      'confirmed',
    );
  });
  it('withholds an English zero headcount without a visual and does not misread 10명 as 0명', () => {
    const input = structuredClone(demos[0].analysis);
    const item = fact('Number of openings: 0', '일반직: 0명');
    input.additional_information = [item];
    expect(normalizeAnalysis(input).additional_information[0].certainty).toBe(
      'uncertain',
    );
    item.source_quote = '일반직: 10명';
    item.text = '10 positions';
    expect(normalizeAnalysis(input).additional_information[0].certainty).toBe(
      'confirmed',
    );
  });
  it('preserves alternative yearless dates without a fabricated year or range', () => {
    const input = structuredClone(demos[0].analysis);
    input.deadlines[0].calendar = {
      kind: 'alternatives',
      dates: [
        { year: null, month: 11, day: 19 },
        { year: null, month: 11, day: 20 },
      ],
      time_text: null,
      tentative: true,
    };
    input.deadlines[0].display_text = 'November 19 or 20 (tentative)';
    expect(normalizeAnalysis(input).deadlines[0].calendar).toEqual(
      input.deadlines[0].calendar,
    );
  });
  it.each([
    { year: 2026, month: 2, day: 29 },
    { year: null, month: 2, day: 30 },
    { year: 2026, month: 4, day: 31 },
  ])('rejects invalid calendar date %j', (date) => {
    const input = structuredClone(demos[0].analysis);
    input.deadlines[0].calendar = {
      kind: 'single',
      dates: [date],
      time_text: null,
      tentative: false,
    };
    expect(() => normalizeAnalysis(input)).toThrow('calendar');
  });
  it.each(['single', 'range', 'alternatives', 'month', 'unknown'] as const)(
    'rejects incompatible %s precision or cardinality',
    (kind) => {
      const input = structuredClone(demos[0].analysis);
      input.deadlines[0].calendar = {
        kind,
        dates:
          kind === 'range' || kind === 'alternatives'
            ? [{ year: null, month: 10, day: 15 }]
            : [
                { year: null, month: 10, day: null },
                { year: null, month: 11, day: null },
              ],
        time_text: null,
        tentative: false,
      };
      expect(() => normalizeAnalysis(input)).toThrow();
    },
  );
  it.each([
    {
      kind: 'range',
      dates: [
        { year: null, month: 10, day: null },
        { year: null, month: 11, day: null },
      ],
    },
    {
      kind: 'range',
      dates: [
        { year: null, month: 12, day: null },
        { year: null, month: 1, day: null },
      ],
    },
    {
      kind: 'range',
      dates: [
        { year: 2026, month: 12, day: null },
        { year: 2027, month: 1, day: null },
      ],
    },
    {
      kind: 'range',
      dates: [
        { year: 2026, month: 10, day: 15 },
        { year: 2026, month: 10, day: null },
      ],
    },
    {
      kind: 'range',
      dates: [
        { year: 2026, month: 10, day: null },
        { year: 2026, month: 10, day: 15 },
      ],
    },
    {
      kind: 'range',
      dates: [
        { year: 2026, month: 10, day: 15 },
        { year: 2026, month: 11, day: null },
      ],
    },
    {
      kind: 'range',
      dates: [
        { year: null, month: 12, day: 15 },
        { year: 2027, month: 1, day: null },
      ],
    },
    {
      kind: 'alternatives',
      dates: [
        { year: null, month: 10, day: null },
        { year: null, month: 11, day: null },
      ],
    },
    {
      kind: 'alternatives',
      dates: [
        { year: null, month: 10, day: 15 },
        { year: null, month: 11, day: null },
      ],
    },
  ] as const)('preserves independent source date precision: %j', (calendar) => {
    const input = structuredClone(demos[0].analysis);
    const date = input.deadlines[0];
    date.source_quote =
      '2026년 10월 15일~10월, 10월~11월 또는 2026년 12월~2027년 1월';
    date.display_text =
      'Source-stated dates; no missing days or years supplied.';
    date.calendar = {
      ...calendar,
      dates: calendar.dates.map((value) => ({ ...value })),
      time_text: null,
      tentative: true,
    };
    const before = structuredClone(input);
    const result = normalizeAnalysis(input);
    expect(result.deadlines[0]).toEqual(date);
    expect(normalizeAnalysis(result)).toEqual(result);
    expect(
      parseSavedResult({ analysis: result, debug: null, synthetic: false })
        .analysis,
    ).toEqual(result);
    expect(input).toEqual(before);
  });
  it.each([
    { kind: 'single', dates: [{ year: null, month: 10, day: null }] },
    { kind: 'month', dates: [{ year: null, month: 10, day: 15 }] },
    {
      kind: 'range',
      dates: [
        { year: 2027, month: 1, day: null },
        { year: 2026, month: 12, day: null },
      ],
    },
    {
      kind: 'range',
      dates: [
        { year: 2026, month: 11, day: null },
        { year: 2026, month: 10, day: 15 },
      ],
    },
    {
      kind: 'range',
      dates: [
        { year: 2026, month: 10, day: 20 },
        { year: 2026, month: 10, day: 15 },
      ],
    },
    {
      kind: 'alternatives',
      dates: [
        { year: null, month: 10, day: null },
        { year: null, month: 10, day: null },
      ],
    },
  ] as const)(
    'still rejects genuinely incompatible or reversed dates: %j',
    (calendar) => {
      const input = structuredClone(demos[0].analysis);
      input.deadlines[0].source_quote = '2026년 및 2027년 일정';
      input.deadlines[0].calendar = {
        ...calendar,
        dates: calendar.dates.map((value) => ({ ...value })),
        time_text: null,
        tentative: false,
      };
      expect(() => normalizeAnalysis(input)).toThrow();
    },
  );
  it('rejects reversed explicit-year ranges', () => {
    const input = structuredClone(demos[0].analysis);
    input.deadlines[0].calendar.dates.reverse();
    expect(() => normalizeAnalysis(input)).toThrow('reversed');
  });
  it('preserves source-stated minimum score alternatives and all accompanying qualifiers', () => {
    const input = emptyAnalysis();
    const item = fact(
      'Any one: TOEIC ≥ 850 or TOEFL iBT ≥ 100. Valid scores only.',
      'TOEIC 850 또는 TOEFL iBT 100, 유효 성적',
    );
    item.visual = {
      kind: 'thresholds',
      match: 'any',
      items: [
        { label: 'TOEIC', value: 850, unit: 'points', operator: 'minimum' },
        { label: 'TOEFL iBT', value: 100, unit: 'points', operator: 'minimum' },
      ],
    };
    input.eligibility = [item];
    expect(normalizeAnalysis(input).eligibility[0]).toEqual(item);
  });
  it.each([
    { minimum: 5, maximum: 2, bound: 'range' },
    { minimum: null, maximum: 3, bound: 'exact' },
    { minimum: null, maximum: null, bound: 'exact' },
    { minimum: 2, maximum: 4, bound: 'minimum' },
    { minimum: 1, maximum: 4, bound: 'maximum' },
    { minimum: 0, maximum: 300000, bound: 'maximum' },
    { minimum: 0, maximum: 200000, bound: 'maximum' },
  ] as const)(
    'withholds an inconsistent optional numeric visual without changing source text %j',
    (visual) => {
      const input = structuredClone(demos[0].analysis);
      input.requirements[0].visual = {
        kind: 'quantity',
        unit: 'students',
        ...visual,
      };
      const original = structuredClone(input);
      const result = normalizeAnalysis(input);
      expect(result.requirements[0]).toEqual({
        ...input.requirements[0],
        visual: null,
      });
      expect(result.uncertainties).toContainEqual({
        field: `Numeric visual: ${input.requirements[0].id}`,
        reason: expect.stringContaining('withheld'),
        source_quote: input.requirements[0].source_quote,
      });
      expect(input).toEqual(original);
      expect(normalizeAnalysis(result)).toEqual(result);
    },
  );
  it.each([
    { minimum: 3, maximum: 3, bound: 'exact' },
    { minimum: 2, maximum: null, bound: 'minimum' },
    { minimum: null, maximum: 300000, bound: 'maximum' },
    { minimum: 2, maximum: 5, bound: 'range' },
  ] as const)('preserves consistent numeric visuals %j', (visual) => {
    const input = structuredClone(demos[0].analysis);
    input.requirements[0].visual = {
      kind: 'quantity',
      unit: 'source unit',
      ...visual,
    };
    expect(normalizeAnalysis(input).requirements[0].visual).toEqual(
      input.requirements[0].visual,
    );
  });
  it('still rejects malformed numeric data and missing required fields', () => {
    const input = structuredClone(demos[0].analysis);
    input.requirements[0].visual = {
      kind: 'quantity',
      minimum: -2,
      maximum: 4,
      bound: 'range',
      unit: 'people',
    };
    expect(() => normalizeAnalysis(input)).toThrow();
    const missing: Record<string, unknown> = { ...input, requirements: [] };
    delete missing.document;
    expect(() => normalizeAnalysis(missing)).toThrow();
  });
});

describe('explicit phase attachments', () => {
  it('restores an exact quoted website identifier after a neutral caption without inferring a URL', () => {
    const input = structuredClone(demos[0].analysis);
    const url = 'https://example.edu/recruitment';
    input.contact.website = fact(
      `Recruitment application website: ${url}`,
      url,
    );
    expect(normalizeAnalysis(input).contact.website?.text).toBe(url);
    input.contact.website.text = `Do not visit ${url}`;
    expect(normalizeAnalysis(input).contact.website?.text).toBe(
      input.contact.website.text,
    );
    input.contact.website.text = `Website: https://other.example.edu`;
    expect(normalizeAnalysis(input).contact.website?.text).toBe(
      input.contact.website.text,
    );
    input.contact.website.text = `Website: ${url}`;
    input.contact.website.certainty = 'uncertain';
    input.contact.website.reason = 'The address needs checking.';
    expect(normalizeAnalysis(input).contact.website?.text).toBe(
      input.contact.website.text,
    );
  });
  it('keeps quoted same-group attachments stable through reordered actions', () => {
    const input = structuredClone(demos[0].analysis);
    const child = input.action_flow[2],
      parent = input.action_flow[3];
    child.attach_to_action_id = parent.id;
    child.attachment_source_quote = '신청시 서류 제출';
    const result = normalizeAnalysis(input);
    expect(result.action_flow[2].attach_to_action_id).toBe(parent.id);
    input.action_flow.reverse();
    expect(
      normalizeAnalysis(input).action_flow.find(
        (action) => action.id === child.id,
      )?.attach_to_action_id,
    ).toBe(parent.id);
  });
  it.each([
    'self',
    'missing',
    'blank',
    'cross-group',
    'uncertain-parent',
    'cycle',
    'descendant-cycle',
  ])(
    'withholds %s attachments without throwing away supported actions',
    (issue) => {
      const input = structuredClone(demos[0].analysis);
      const child = input.action_flow[2],
        parent = input.action_flow[3];
      child.attach_to_action_id = parent.id;
      child.attachment_source_quote = '신청시 서류 제출';
      if (issue === 'self') child.attach_to_action_id = child.id;
      if (issue === 'missing') child.attach_to_action_id = 'missing';
      if (issue === 'blank') child.attachment_source_quote = '  ';
      if (issue === 'cross-group') parent.group_id = null;
      if (issue === 'uncertain-parent')
        parent.reason = 'The phase cannot be read confidently.';
      if (issue === 'cycle' || issue === 'descendant-cycle') {
        parent.attach_to_action_id = child.id;
        parent.attachment_source_quote = '상호 참조';
      }
      if (issue === 'descendant-cycle') {
        input.action_flow[1].attach_to_action_id = child.id;
        input.action_flow[1].attachment_source_quote = '연결';
      }
      const result = normalizeAnalysis(input);
      const detached = result.action_flow.find(
        (action) => action.id === child.id,
      )!;
      expect(detached.attach_to_action_id).toBeNull();
      expect(detached.group_id).toBeNull();
      expect(detached.certainty).toBe('confirmed');
      expect(
        result.uncertainties.some((entry) =>
          entry.field.startsWith('Action attachment'),
        ),
      ).toBe(true);
      if (issue === 'descendant-cycle')
        expect(result.action_flow[1].group_id).toBeNull();
      expect(normalizeAnalysis(result)).toEqual(result);
    },
  );
});

describe('strict persisted record adapters', () => {
  it('keeps old reported tokens but withholds estimates that lacked actual tier and cache-write accounting', () => {
    const old = {
      ...oldResult(),
      debug: {
        model: 'older-model',
        duration_ms: 1000,
        input_tokens: 100,
        output_tokens: 50,
        cached_input_tokens: 10,
        estimated_cost_usd: 0.007,
        schema_validation: 'valid',
        uncertainty_detected: false,
      },
    };
    expect(parseSavedResult(old).debug).toMatchObject({
      input_tokens: 100,
      output_tokens: 50,
      estimated_cost_usd: null,
      returned_model: null,
      cache_write_tokens: null,
      prompt_version: 'legacy-unknown',
    });
  });
  it.each(['published', 'template', 'legacy'] as const)(
    'reads exact %s shape conservatively without guessed date semantics',
    (version) => {
      const old = oldResult(version);
      const result = parseSavedResult(old);
      expect(resultSchema.safeParse(old).success).toBe(false);
      expect(result.analysis.deadlines[0].display_text).toBe(
        old.analysis.deadlines[0].display_text,
      );
      expect(result.analysis.deadlines[0].calendar).toEqual({
        kind: 'unknown',
        dates: [],
        time_text: null,
        tentative: false,
      });
      expect(
        result.analysis.action_flow.every(
          (action) => action.participation === 'unspecified',
        ),
      ).toBe(true);
      expect(parseSavedResult(result)).toEqual(result);
      expect(parseSavedResult(old)).toEqual(result);
      if (version === 'published')
        expect(
          getLinkedFact(result.analysis, result.analysis.action_links[0])?.id,
        ).toBe('deadlines-1');
      else expect(result.analysis.action_links).toEqual([]);
    },
  );
  it('rejects mixed-version records and unknown keys instead of loosely repairing them', () => {
    const old = oldResult();
    Reflect.set(old.analysis.eligibility[0], 'id', 'mixed');
    expect(() => parseSavedResult(old)).toThrow();
    const current = {
      analysis: structuredClone(demos[2].analysis),
      debug: null,
      synthetic: true,
    };
    Reflect.deleteProperty(current.analysis, 'action_links');
    expect(() => parseSavedResult(current)).toThrow();
  });
  it('rejects damaged historical dates and missing fact references', () => {
    const old = oldResult();
    old.analysis.deadlines[0].end = '2026-02-31';
    expect(() => parseSavedResult(old)).toThrow('calendar');
    old.analysis.deadlines[0].end = '2026-10-08';
    old.analysis.action_links[0].index = 900;
    expect(() => parseSavedResult(old)).toThrow('reference');
  });
  it('keeps a valid current result unchanged', () => {
    const current = {
      analysis: structuredClone(demos[2].analysis),
      debug: null,
      synthetic: true,
    };
    expect(parseSavedResult(current)).toEqual(current);
  });
});
