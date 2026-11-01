import { describe, expect, it } from 'vitest';
import { demos, fact } from './fixtures';
import { classifyNotice, priorityRuleVersion } from './priority';
import {
  normalizeAnalysis,
  type Analysis,
  type PrioritySignal,
} from './schema';

function emptyNotice(): Analysis {
  const analysis = structuredClone(demos[0].analysis);
  for (const field of [
    'action_flow',
    'action_groups',
    'action_links',
    'priority_signals',
    'deadlines',
    'locations',
    'eligibility',
    'requirements',
    'documents_required',
    'benefits',
    'warnings',
    'additional_information',
    'extracted_information',
    'uncertainties',
  ] as const)
    analysis[field] = [];
  analysis.contact = {
    department: null,
    phone: null,
    email: null,
    website: null,
    method: null,
  };
  return analysis;
}

function signal(
  id: string,
  kind: PrioritySignal['kind'] = 'background',
): PrioritySignal {
  return {
    kind,
    fact_ids: [id],
    action_ids: [],
    source_quote: '참고: 지난 행사 사진',
    certainty: 'confirmed',
    reason: null,
  };
}

function backgroundNotice() {
  const analysis = emptyNotice();
  const item = fact(
    'Photos from last year, provided as background.',
    '참고: 지난 행사 사진',
  );
  analysis.additional_information = [item];
  analysis.priority_signals = [signal(item.id)];
  return { analysis, item };
}

describe('source-based importance policy without a profile', () => {
  it('classifies only supported nonessential background as skippable and records a rule version', () => {
    const { analysis, item } = backgroundNotice();
    const result = classifyNotice(normalizeAnalysis(analysis));
    expect(result.level).toBe('skippable');
    expect(result.items[`fact:${item.id}`]).toMatchObject({
      level: 'skippable',
      rule: 'supported-background',
      needsCheck: false,
    });
    expect(result.explanation).toContain('No personal relevance judgment');
    expect(result.ruleVersion).toBe(priorityRuleVersion);
  });
  it('keeps source-only background green while acknowledging Less relevant feedback', () => {
    const { analysis } = backgroundNotice();
    expect(classifyNotice(analysis, undefined, 'less')).toMatchObject({
      level: 'skippable',
      personalized: true,
    });
    expect(classifyNotice(analysis, undefined, 'less').explanation).toContain(
      'less relevant',
    );
  });

  it('does not treat a step required only for applicants as a universal obligation', () => {
    const analysis = emptyNotice();
    const action = {
      ...demos[0].analysis.action_flow[0],
      group_id: null,
      title: 'Submit the application',
      instruction: 'Submit the form if you wish to apply.',
      importance: 'normal' as const,
      participation: 'required' as const,
    };
    analysis.action_flow = [action];
    const result = classifyNotice(normalizeAnalysis(analysis));
    expect(result.level).toBe('potential');
    expect(result.items[`action:${action.id}`].explanation).toContain(
      'eligibility have not been checked',
    );
  });
  it.each([
    [
      'Preferred qualifications: Korean Certified Public Accountant license.',
      '우대사항 한국공인회계사 자격증 소지자',
    ],
    [
      'Additional credentials: CPA license.',
      '우대사항 한국공인회계사 자격증 소지자',
    ],
    ['A transcript is required.', '성적증명서 필수'],
    ['Contact the office by email.', '이메일 문의'],
    ['Submit your form online.', '신청서 제출'],
  ])(
    'does not let a background tag hide a misplaced substantive fact: %s',
    (text, quote) => {
      const { analysis, item } = backgroundNotice();
      Object.assign(item, { text, source_quote: quote });
      analysis.priority_signals[0].source_quote = quote;
      const result = classifyNotice(analysis);
      expect(result.items[`fact:${item.id}`]).toMatchObject({
        level: 'potential',
        needsCheck: true,
        rule: 'substantive-background-conflict',
      });
      expect(result.needsCheck).toBe(true);
      expect(result.level).not.toBe('skippable');
    },
  );

  it.each(['obligation', 'consequential_change'] as const)(
    'promotes a supported %s and explains its audience scope',
    (kind) => {
      const analysis = emptyNotice();
      const item = fact(
        'Enrollment confirmation is mandatory for enrolled students.',
        '재학생 등록 확인 필수',
      );
      analysis.requirements = [item];
      analysis.priority_signals = [
        { ...signal(item.id, kind), source_quote: item.source_quote },
      ];
      const result = classifyNotice(normalizeAnalysis(analysis));
      expect(result.level).toBe('important');
      expect(result.explanation).toContain(
        'does not confirm that it applies to you',
      );
      expect(result.items[`fact:${item.id}`].level).toBe('important');
    },
  );

  it('shows a critical deadline as conditionally important without guessing whether the viewer will apply', () => {
    const analysis = emptyNotice();
    analysis.deadlines = [structuredClone(demos[0].analysis.deadlines[0])];
    const result = classifyNotice(normalizeAnalysis(analysis));
    expect(result.level).toBe('important');
    expect(
      result.items[`fact:${analysis.deadlines[0].id}`].explanation,
    ).toContain('if you participate');
  });

  it('never uses the current date to silently discard a past critical deadline', () => {
    const analysis = emptyNotice();
    analysis.deadlines = [structuredClone(demos[0].analysis.deadlines[0])];
    analysis.deadlines[0].calendar.dates = [{ year: 2000, month: 1, day: 1 }];
    analysis.deadlines[0].calendar.kind = 'single';
    expect(classifyNotice(normalizeAnalysis(analysis)).level).toBe('important');
  });

  it.each([
    'deadlines',
    'locations',
    'eligibility',
    'requirements',
    'documents_required',
    'benefits',
    'warnings',
    'contact',
    'action_flow',
  ] as const)(
    'does not downgrade substantive %s using a background signal',
    (section) => {
      const analysis = emptyNotice();
      const item = fact('A source-supported condition.', '명시된 조건');
      if (section === 'contact') analysis.contact.department = item;
      else if (section === 'deadlines')
        analysis.deadlines = [
          { ...demos[0].analysis.deadlines[0], importance: 'normal' },
        ];
      else if (section === 'locations')
        analysis.locations = [{ ...item, label: 'Venue' }];
      else if (section === 'action_flow')
        analysis.action_flow = [
          { ...demos[0].analysis.action_flow[0], group_id: null },
        ];
      else analysis[section] = [item];
      const target =
        section === 'action_flow'
          ? analysis.action_flow[0]
          : section === 'deadlines'
            ? analysis.deadlines[0]
            : item;
      analysis.priority_signals = [
        {
          ...signal(target.id),
          fact_ids: section === 'action_flow' ? [] : [target.id],
          action_ids: section === 'action_flow' ? [target.id] : [],
        },
      ];
      const result = classifyNotice(normalizeAnalysis(analysis));
      expect(result.level).toBe('potential');
      expect(
        Object.values(result.items).every(
          (decision) => decision.level !== 'skippable',
        ),
      ).toBe(true);
    },
  );

  it.each([
    'uncertain-fact',
    'blank-fact',
    'uncertain-signal',
    'blank-signal',
    'missing-target',
  ] as const)('withholds skippable judgments for %s', (issue) => {
    const { analysis, item } = backgroundNotice();
    if (issue === 'uncertain-fact') item.certainty = 'uncertain';
    if (issue === 'blank-fact') item.source_quote = '   ';
    if (issue === 'uncertain-signal')
      analysis.priority_signals[0].certainty = 'uncertain';
    if (issue === 'blank-signal')
      analysis.priority_signals[0].source_quote = '   ';
    if (issue === 'missing-target')
      analysis.priority_signals[0].fact_ids.push('missing');
    const result = classifyNotice(normalizeAnalysis(analysis));
    expect(result.level).toBe('potential');
    expect(result.needsCheck).toBe(true);
    expect(result.items[`fact:${item.id}`].level).toBe('potential');
  });

  it('does not promote uncertain obligations to confident importance', () => {
    const { analysis, item } = backgroundNotice();
    analysis.priority_signals = [
      {
        ...signal(item.id, 'obligation'),
        certainty: 'uncertain',
        reason: 'The requirement wording is blurred.',
      },
    ];
    expect(classifyNotice(normalizeAnalysis(analysis))).toMatchObject({
      level: 'potential',
      needsCheck: true,
    });
  });

  it('keeps unresolved uncertainty visible when a supported critical detail stays important', () => {
    const analysis = structuredClone(demos[1].analysis);
    expect(classifyNotice(analysis)).toMatchObject({
      level: 'important',
      needsCheck: true,
    });
  });

  it('cannot lower critical details even when the source also has background', () => {
    const { analysis, item } = backgroundNotice();
    analysis.deadlines = [structuredClone(demos[0].analysis.deadlines[0])];
    const result = classifyNotice(normalizeAnalysis(analysis));
    expect(result.level).toBe('important');
    expect(result.items[`fact:${item.id}`].level).toBe('skippable');
  });

  it('does not invent ineligibility when there is no profile', () => {
    const analysis = emptyNotice();
    analysis.eligibility = [
      fact('Undergraduate students only.', '학부생만 지원 가능'),
    ];
    const result = classifyNotice(normalizeAnalysis(analysis));
    expect(result.level).toBe('potential');
    expect(result.explanation).toContain('eligibility have not been checked');
  });

  it('namespaces action and fact IDs without rejecting valid older saves', () => {
    const analysis = emptyNotice();
    const item = fact('Background context.', '배경 정보');
    analysis.additional_information = [item];
    analysis.action_flow = [
      { ...demos[0].analysis.action_flow[0], id: item.id, group_id: null },
    ];
    analysis.priority_signals = [signal(item.id)];
    const result = classifyNotice(normalizeAnalysis(analysis));
    expect(result.items[`fact:${item.id}`].level).toBe('skippable');
    expect(result.items[`action:${item.id}`].level).toBe('potential');
  });

  it('keeps an empty or unreadable notice out of the skippable category', () => {
    const analysis = emptyNotice();
    analysis.quality.assessment = 'unreadable';
    expect(classifyNotice(analysis)).toMatchObject({
      level: 'potential',
      needsCheck: true,
    });
  });
});
