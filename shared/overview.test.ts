import { describe, it, expect } from 'vitest';
import {
  normalizeOverview,
  classifyOverview,
  overviewPoints,
  readableOverviewPoints,
} from './overview';
import { blankProfile } from './profile';
import { overviewFixture } from '../tests/overviewFixture';

describe('compact overview contracts', () => {
  it('keeps only compact eligibility values linked to readable eligibility evidence', () => {
    const overview = overviewFixture();
    overview.points[2] = {
      section: 'eligibility',
      text: 'Applicants must be at least 18.',
      source_quote: '만 18세 이상 지원 가능',
    };
    overview.points.push({
      section: 'eligibility',
      text: 'Foreigners may apply.',
      source_quote: '외국인 ... 신청 가능',
    });
    overview.eligibility_summary = {
      age: { text: '18+', point: 2 },
      citizenship: { text: 'Korean nationals', point: 0 },
      foreigners: { allowed: true, point: 4 },
      education_employment: { text: 'Current students', point: 5 },
    };
    expect(normalizeOverview(overview).eligibility_summary).toEqual({
      age: overview.eligibility_summary.age,
      citizenship: null,
      foreigners: null,
      education_employment: null,
    });
  });
  it('does not turn an edition number or trip duration into an eligibility age', () => {
    const overview = overviewFixture();
    overview.points[2] = {
      section: 'eligibility',
      text: 'University students are welcome on the 18-day study trip.',
      source_quote: '18기 대학생 유럽건축기행, 17박18일',
    };
    overview.eligibility_summary = {
      age: { text: '18+', point: 2 },
      citizenship: null,
      foreigners: null,
      education_employment: { text: 'University students', point: 2 },
    };
    expect(normalizeOverview(overview).eligibility_summary).toEqual({
      ...overview.eligibility_summary,
      age: null,
    });
  });
  it('keeps distinct schedule options and withholds unquoted years', () => {
    const input = overviewFixture();
    const first = {
      kind: 'event' as const,
      label: 'Team A',
      date: 'Jul 13–30, 2027',
      time: null,
      source_quote: 'A팀 2027.7.13~7.30',
    };
    const second = {
      ...first,
      label: 'Team B',
      date: 'Aug 3–20, 2027',
      source_quote: 'B팀 2027.8.3~8.20',
    };
    input.schedule = [
      first,
      first,
      second,
      { ...first, date: 'Jul 13–30, 2028' },
    ];
    const normalized = normalizeOverview(input);
    expect(normalized.schedule).toEqual([first, second]);
    expect(normalized.uncertainties.join(' ')).toContain('schedule date');
    expect(normalizeOverview(normalized)).toEqual(normalized);
  });
  it('keeps short date/time/location values linked to quoted facts without changing topic evidence', () => {
    const input = overviewFixture();
    input.points[1] = {
      section: 'deadlines',
      text: 'Apply by September 20 at 18:00',
      source_quote: '신청 9월 20일 18:00까지',
    };
    input.points.push({
      section: 'locations',
      text: 'Visit the student hall',
      source_quote: '학생회관',
    });
    input.compact_facts = [
      { kind: 'time', text: '18:00', point: 1 },
      { kind: 'location', text: 'Student hall', point: 4 },
      { kind: 'date', text: 'Apply by Sep 20', point: 1 },
    ];
    const result = normalizeOverview(input);
    expect(result.compact_facts).toEqual([
      input.compact_facts[2],
      input.compact_facts[0],
      input.compact_facts[1],
    ]);
    expect(result.topics).toEqual(input.topics);
    expect(normalizeOverview(result)).toEqual(result);
  });
  it('withholds a compact year absent from the quote while retaining the supported overview', () => {
    const input = overviewFixture();
    input.compact_facts = [{ kind: 'date', text: 'Sep 20, 2026', point: 1 }];
    const result = normalizeOverview(input);
    expect(result.compact_facts).toEqual([]);
    expect(result.points).toEqual(input.points);
    expect(result.uncertainties.join(' ')).toContain(
      'compact date, time or location',
    );
    expect(normalizeOverview(result)).toEqual(result);
  });
  it('does not pair one deadline date with another event’s time', () => {
    const input = overviewFixture();
    input.points.push({
      section: 'deadlines',
      text: 'Training starts at 10:00',
      source_quote: '교육 시작 10:00',
    });
    input.compact_facts = [
      { kind: 'date', text: 'Apply by Sep 20', point: 1 },
      { kind: 'time', text: '10:00', point: 4 },
    ];
    const result = normalizeOverview(input);
    expect(result.compact_facts).toEqual([input.compact_facts[0]]);
    expect(result.uncertainties.join(' ')).toContain('withheld');
  });
  it.each(['missing-reference', 'wrong-section', 'duplicate-kind'] as const)(
    'withholds an unsupported compact fact: %s',
    (kind) => {
      const input = overviewFixture();
      input.compact_facts =
        kind === 'duplicate-kind'
          ? [
              { kind: 'date', text: 'Sep 20', point: 1 },
              { kind: 'date', text: 'Sep 1–20', point: 1 },
            ]
          : [
              {
                kind: 'location',
                text: 'Student hall',
                point: kind === 'missing-reference' ? 5 : 0,
              },
            ];
      const result = normalizeOverview(input);
      expect(result.compact_facts).toHaveLength(
        kind === 'duplicate-kind' ? 1 : 0,
      );
      expect(result.uncertainties.join(' ')).toContain('withheld');
    },
  );
  it('withholds a positive eligibility claim when its Korean quote instead gives an exclusion', () => {
    const input = overviewFixture();
    input.points[2] = {
      section: 'eligibility',
      text: 'Fourth-year undergraduates are eligible.',
      source_quote: '학부 4학년 재학생, 석사 진학 예정자 제외',
    };
    input.audience = {
      levels: ['undergraduate'],
      restriction: 'only_listed_levels',
      other_conditions: false,
      point: 2,
    };
    const result = normalizeOverview(input);
    expect(result.points[2].text).toContain('exclusions');
    expect(result.audience).toBeNull();
    expect(result.uncertainties.join(' ')).toContain('withheld');
    expect(normalizeOverview(result)).toEqual(result);
  });
  it('retains stated enrollment when a semester is excluded from a calculation', () => {
    const input = overviewFixture();
    input.points[2] = {
      section: 'eligibility',
      text: 'Applicants must be currently enrolled undergraduates with two regular semesters remaining, calculated without the fall semester.',
      source_quote:
        '학부 재학생 (가을 학기를 제외한 정규 잔여학기가 2학기 남은 경우)',
    };
    input.audience = {
      levels: ['undergraduate'],
      restriction: 'only_listed_levels',
      other_conditions: true,
      point: 2,
    };
    const result = normalizeOverview(input);
    expect(result.audience).toEqual(input.audience);
    expect(result.points[2]).toEqual(input.points[2]);
    expect(result.uncertainties).toEqual([]);
  });
  it('withholds an eligibility exclusion that drops a printed lookback period', () => {
    const input = overviewFixture();
    input.points[2] = {
      section: 'eligibility',
      text: 'Previous participants are excluded.',
      source_quote: '최근 3년 이내 참여자는 신청 불가',
    };
    const incomplete = normalizeOverview(input);
    expect(
      readableOverviewPoints(incomplete).some(({ index }) => index === 2),
    ).toBe(false);
    expect(incomplete.uncertainties.join(' ')).toContain('A time limit');

    input.points[2].text =
      'Participants from the last three years are excluded.';
    const complete = normalizeOverview(input);
    expect(readableOverviewPoints(complete)).toContainEqual({
      ...input.points[2],
      index: 2,
    });
  });
  it('preserves quoted Korean content without inventing dates and is idempotent', () => {
    const input = overviewFixture();
    const before = structuredClone(input);
    expect(normalizeOverview(normalizeOverview(input))).toEqual(input);
    expect(input).toEqual(before);
    expect(normalizeOverview(input).points[1].text).not.toMatch(/2026/);
  });
  it.each(['missing-reference', 'no-facts', 'unreadable-facts', 'extra-field'])(
    'rejects malformed %s',
    (kind) => {
      const input = overviewFixture();
      if (kind === 'missing-reference') input.topics[0].point = 5;
      if (kind === 'no-facts') input.points = [];
      if (kind === 'unreadable-facts') input.status = 'unreadable';
      if (kind === 'extra-field')
        Object.assign(input, { html: '<script>bad()</script>' });
      expect(() => normalizeOverview(input)).toThrow();
    },
  );
  it('repairs repeated topic references without discarding their source facts', () => {
    const input = overviewFixture();
    input.topics.push({ ...input.topics[0], point: 1 });
    const result = normalizeOverview(input);
    expect(result.topics).toHaveLength(1);
    expect(result.points).toEqual(input.points);
    expect(normalizeOverview(result)).toEqual(result);
  });
  it('withholds funding labels for gift-certificate draws and keeps their actual text', () => {
    const input = overviewFixture();
    input.points[0] = {
      section: 'benefits',
      text: 'Win a KRW 5,000 gift certificate in a draw',
      source_quote: '추첨을 통해 상품권 5천원 증정',
    };
    input.topics = [{ category: 'funding', point: 0 }];
    const result = normalizeOverview(input);
    expect(result.topics).toEqual([]);
    expect(result.points).toEqual(input.points);
    expect(result.uncertainties).toContainEqual(
      expect.stringContaining('not funding'),
    );
  });
  it('withholds a broken optional audience association while keeping the readable overview', () => {
    const input = overviewFixture();
    input.audience!.point = 0;
    const result = normalizeOverview(input);
    expect(result.audience).toBeNull();
    expect(result.points).toEqual(input.points);
    expect(result.uncertainties).toContainEqual(
      expect.stringContaining('Eligibility was not established'),
    );
    expect(normalizeOverview(result)).toEqual(result);
  });
  it('does not confidently narrow an audience when a quoted leave exception was omitted', () => {
    const input = overviewFixture();
    input.points[2] = {
      section: 'eligibility',
      text: 'Applicants must be enrolled undergraduates',
      source_quote:
        '학부 재학생 *휴학생도 참여는 가능하나 지원 대상에서는 제외',
    };
    const result = normalizeOverview(input);
    expect(result.uncertainties).toContainEqual(
      expect.stringContaining('students on leave'),
    );
    expect(
      overviewPoints(result, 'important').some(
        (point) => point.section === 'eligibility',
      ),
    ).toBe(false);
  });
  it('withholds inferred-year sentences and exposes their evidence problem', () => {
    const input = overviewFixture();
    input.points[1].text = 'Apply September 20, 2026';
    const result = normalizeOverview(input);
    expect(result.uncertainties.length).toBeGreaterThan(0);
    expect(
      overviewPoints(result, 'important').some((point) => point.index === 1),
    ).toBe(false);
    expect(normalizeOverview(result)).toEqual(result);
  });
  it('limits important/potential/skip views to three/one/zero source-linked sentences', () => {
    const input = overviewFixture();
    expect(
      overviewPoints(input, 'important').map((point) => point.section),
    ).toEqual(['context', 'deadlines', 'action_flow']);
    expect(overviewPoints(input, 'potential')).toHaveLength(1);
    expect(overviewPoints(input, 'skippable')).toEqual([]);
  });
});

describe('first-pass personal ranking', () => {
  it('does not treat a recruiting headline as background just because of a model tag', () => {
    const input = overviewFixture();
    input.points = [input.points[0]];
    input.audience = null;
    input.topics = [];
    input.purpose = 'background';
    expect(classifyOverview(input, blankProfile()).level).toBe('potential');
    input.points[0] = {
      section: 'context',
      text: 'Welcome to campus',
      source_quote: '캠퍼스에 오신 것을 환영합니다',
    };
    expect(classifyOverview(input, blankProfile()).level).toBe('skippable');
  });
  it('does not make an optional deadline universally important or assume a blank profile is uninterested', () => {
    expect(classifyOverview(overviewFixture(), blankProfile())).toMatchObject({
      level: 'potential',
      needsCheck: false,
    });
  });
  it('names the matched priority and verifies the stated audience', () => {
    const profile = blankProfile();
    profile.categories.research = 'priority';
    expect(classifyOverview(overviewFixture(), profile)).toMatchObject({
      level: 'important',
      explanation: expect.stringContaining('Research opportunities'),
    });
    const input = overviewFixture();
    input.audience = null;
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'important',
      needsCheck: true,
    });
  });
  it('uses a stated graduate-only requirement before the category setting', () => {
    const input = overviewFixture();
    input.points[2] = {
      section: 'eligibility',
      text: 'Only currently enrolled graduate students may apply.',
      source_quote: '대학원 재학생만 지원 가능',
    };
    input.audience = {
      levels: ['masters', 'doctoral'],
      restriction: 'only_listed_levels',
      other_conditions: false,
      point: 2,
    };
    const profile = blankProfile();
    profile.categories.research = 'priority';
    profile.study_level = 'undergraduate';
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'skippable',
      rule: 'overview-study-level-mismatch',
    });
    profile.study_level = 'doctoral';
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'important',
      needsCheck: false,
    });
    profile.study_level = null;
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'important',
      needsCheck: true,
    });
  });
  it('combines eligibility for separate student tracks without treating excluded groups as eligible', () => {
    const input = overviewFixture();
    input.points[2] = {
      section: 'eligibility',
      text: 'Undergraduate applicants must meet enrollment and grade requirements; prospective master’s students are excluded.',
      source_quote: '학부 재학생으로 성적 기준 충족. 석사 진학 예정자 제외.',
    };
    input.points.push({
      section: 'eligibility',
      text: 'Master’s and doctoral applicants must be enrolled in a designated research lab.',
      source_quote: '지정 연구실 석사 또는 박사 과정에 재학 중인 자.',
    });
    input.audience = {
      levels: ['undergraduate', 'masters', 'doctoral'],
      restriction: 'only_listed_levels',
      other_conditions: true,
      point: 2,
    };
    input.coverage = 'limited';
    input.uncertainties = [
      'Eligibility: it is unclear which fourth-year undergraduates the exclusion applies to.',
    ];
    const profile = blankProfile();
    profile.categories.research = 'priority';
    profile.study_level = 'not_student';
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'skippable',
      rule: 'overview-study-level-mismatch',
    });
    profile.study_level = 'masters';
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'important',
      needsCheck: true,
    });
    input.points.push({
      section: 'eligibility',
      text: 'Alumni may also apply.',
      source_quote: '졸업생도 지원할 수 있습니다.',
    });
    profile.study_level = 'not_student';
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'important',
      needsCheck: true,
    });
  });
  it.each([
    'unsupported wording',
    'omitted doctoral level',
    'unreadable eligibility',
    'existing duty',
  ])('keeps an important notice for review when there is %s', (scenario) => {
    const input = overviewFixture();
    input.points[2] = {
      section: 'eligibility',
      text: 'Only currently enrolled graduate students may apply.',
      source_quote: '대학원 재학생만 지원 가능',
    };
    input.audience = {
      levels: ['masters', 'doctoral'],
      restriction: 'only_listed_levels',
      other_conditions: false,
      point: 2,
    };
    const profile = blankProfile();
    profile.categories.research = 'priority';
    profile.study_level = 'undergraduate';
    if (scenario === 'unsupported wording')
      input.points[2].text =
        'Undergraduates considering graduate study are welcome.';
    if (scenario === 'omitted doctoral level') {
      input.audience.levels = ['masters'];
      profile.study_level = 'doctoral';
    }
    if (scenario === 'unreadable eligibility')
      input.uncertainties = [
        'Eligibility: part of the permitted audience is unreadable.',
      ];
    if (scenario === 'existing duty') input.follow_up = 'existing_duty';
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'important',
      needsCheck: true,
    });
  });
  it.each([
    'limited',
    'uncertain',
    'conditional',
    'unknown-followup',
    'unresolved-profile',
    'partial-avoidance',
    'funding-goal',
  ])(
    'keeps the displayed category preference when the reading has %s',
    (condition) => {
      const input = overviewFixture();
      const profile = blankProfile();
      profile.categories.research = 'avoid';
      if (condition === 'limited') input.coverage = 'limited';
      if (condition === 'uncertain')
        input.uncertainties = ['Eligibility is blurry'];
      if (condition === 'conditional') input.follow_up = 'present';
      if (condition === 'unknown-followup') input.follow_up = 'unknown';
      if (condition === 'unresolved-profile')
        profile.unresolved = ['Only in Seoul'];
      if (condition === 'partial-avoidance')
        input.topics.push({ category: 'funding', point: 0 });
      if (condition === 'funding-goal')
        profile.goals.push({
          label: 'Paid work',
          category: 'careers',
          keywords: [],
          preference: 'priority',
          requires_funding: true,
        });
      expect(classifyOverview(input, profile).level).toBe('skippable');
    },
  );
  it('keeps a configured category preference when per-notice feedback is given', () => {
    const profile = blankProfile();
    profile.categories.research = 'avoid';
    expect(classifyOverview(overviewFixture(), profile).level).toBe(
      'skippable',
    );
    expect(classifyOverview(overviewFixture(), profile, 'less').level).toBe(
      'skippable',
    );
    expect(
      classifyOverview(overviewFixture(), blankProfile(), 'less').level,
    ).toBe('potential');
    expect(
      classifyOverview(overviewFixture(), profile, 'unsure'),
    ).toMatchObject({ level: 'skippable', needsCheck: true });
  });
  it('retains a check for obligations in a category marked usually irrelevant', () => {
    const input = overviewFixture();
    input.purpose = 'obligation';
    const profile = blankProfile();
    profile.categories.research = 'avoid';
    expect(classifyOverview(input, profile, 'less')).toMatchObject({
      level: 'skippable',
      needsCheck: true,
    });
  });
  it('separates optional steps, existing duties and legacy ambiguous readings', () => {
    const input = overviewFixture();
    const profile = blankProfile();
    profile.categories.research = 'avoid';
    input.follow_up = 'optional_steps';
    input.uncertainties = ['The exact deadline is unclear'];
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'skippable',
      needsCheck: true,
    });
    input.follow_up = 'existing_duty';
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'skippable',
      needsCheck: true,
    });
    input.follow_up = 'present';
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'skippable',
      needsCheck: true,
    });
    profile.categories.research = 'priority';
    input.audience = null;
    expect(classifyOverview(input, profile)).toMatchObject({
      level: 'important',
      needsCheck: true,
    });
  });
  it.each([
    ['avoid', 'skippable'],
    ['interested', 'potential'],
    ['priority', 'important'],
    ['unset', 'potential'],
  ] as const)(
    'uses %s for the displayed topic even when a secondary topic is a priority',
    (preference, level) => {
      const input = overviewFixture('event');
      input.topics.push({ category: 'academic', point: 0 });
      const profile = blankProfile();
      profile.categories.events = preference;
      profile.categories.academic = 'priority';
      expect(classifyOverview(input, profile).level).toBe(level);
    },
  );
  it('does not mistake room-use guidance for a universal duty, while retaining actual lab duties', () => {
    const input = overviewFixture();
    input.purpose = 'obligation';
    input.title = 'Creative Computing Lab Use Guidelines';
    input.points[0] = {
      section: 'context',
      text: 'Rules for using the lab',
      source_quote: '연구실 이용 수칙',
    };
    expect(classifyOverview(input, blankProfile()).level).toBe('potential');
    input.title = 'Mandatory lab safety training';
    expect(classifyOverview(input, blankProfile()).level).toBe('important');
  });
  it('keyword boundaries avoid matching AI within unrelated words or claiming unverified goal labels', () => {
    const input = overviewFixture();
    const profile = blankProfile();
    profile.goals = [
      {
        label: 'Research in Seoul',
        category: 'research',
        keywords: ['AI'],
        preference: 'priority',
        requires_funding: false,
      },
    ];
    input.points[0].text = 'Training research';
    expect(classifyOverview(input, profile).level).toBe('potential');
    input.points[0].text = 'AI research';
    const result = classifyOverview(input, profile);
    expect(result).toMatchObject({
      level: 'important',
      explanation: expect.stringContaining('mentions AI'),
    });
    expect(result.explanation).not.toContain('Seoul');
  });
});
