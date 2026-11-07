import { describe, it, expect } from 'vitest';
import { demos, fact } from './fixtures';
import {
  blankProfile,
  hasPreferences,
  profileStoreSchema,
  userProfileSchema,
  validateInterpretation,
} from './profile';
import { classifyNotice } from './priority';
import { supportedRelevance } from './relevance';
import { normalizeAnalysis, parseSavedResult } from './schema';

const research = () => structuredClone(demos[0].analysis);
describe('confirmed profile rules', () => {
  it('keeps blank, notes-only and unapplied drafts identical to the source-only classifier', () => {
    const a = research(),
      profile = blankProfile();
    expect(hasPreferences(profile)).toBe(false);
    expect(classifyNotice(a, profile)).toEqual(classifyNotice(a));
    profile.notes = 'I need research funding';
    profile.drafts = {
      suggestions: [
        {
          label: 'Research',
          category: 'research',
          preference: 'priority',
          keywords: [],
          requires_funding: false,
          source_text: 'research',
        },
      ],
      unresolved: [],
    };
    expect(classifyNotice(a, profile)).toEqual(classifyNotice(a));
  });
  it('does not turn unselected categories into disinterest', () => {
    const profile = blankProfile();
    profile.categories.sports = 'interested';
    expect(classifyNotice(research(), profile).level).toBe('potential');
  });
  it('keeps a priority relevant while eligibility remains unchecked', () => {
    const profile = blankProfile();
    profile.categories.research = 'priority';
    const result = classifyNotice(research(), profile);
    expect(result).toMatchObject({
      level: 'important',
      needsCheck: true,
      rule: 'confirmed-priority-opportunity',
    });
    expect(result.explanation).toContain('eligibility');
  });
  it('raises a source-supported eligible priority opportunity without implying an obligation', () => {
    const a = research();
    a.relevance!.audience!.other_conditions = false;
    const profile = blankProfile();
    profile.study_level = 'undergraduate';
    profile.categories.research = 'priority';
    expect(classifyNotice(a, profile)).toMatchObject({
      level: 'important',
      rule: 'confirmed-priority-opportunity',
    });
    expect(classifyNotice(a, profile).explanation).toContain(
      'not an obligation',
    );
  });
  it.each(['All students are welcome.', 'No audience information was stated.'])(
    'does not treat %s as unrestricted access for everyone',
    (text) => {
      const a = research();
      a.eligibility[0].text = text;
      a.relevance!.audience!.restriction = 'open_to_everyone';
      a.relevance!.audience!.levels = [];
      a.relevance!.audience!.other_conditions = false;
      expect(supportedRelevance(a)!.audience).toBeNull();
    },
  );
  it('accepts an explicitly unrestricted audience without inventing user context', () => {
    const a = research();
    a.eligibility[0].text = 'Anyone may participate.';
    a.eligibility[0].source_quote = '누구나 참여 가능';
    Object.assign(a.relevance!.audience!, {
      restriction: 'open_to_everyone',
      levels: [],
      other_conditions: false,
      source_quote: a.eligibility[0].source_quote,
    });
    const profile = blankProfile();
    profile.categories.research = 'priority';
    expect(classifyNotice(a, profile).rule).toBe(
      'confirmed-priority-opportunity',
    );
    expect(profile.study_level).toBeNull();
  });
  it.each([
    'Participation is free.',
    'Networking with mentors.',
    'No pay is provided.',
    'This position is not paid.',
    'No salary is offered.',
  ])('does not treat %s as pay or funding', (text) => {
    const a = research();
    a.benefits[0].text = text;
    expect(supportedRelevance(a)!.funding).toBeNull();
    expect(supportedRelevance(a)!.incomplete).toBe(true);
  });
  it('rejects funding evidence that cites eligibility instead of a benefit', () => {
    const a = research();
    a.relevance!.funding = {
      item_keys: [`fact:${a.eligibility[0].id}`],
      source_quote: a.eligibility[0].source_quote,
      certainty: 'confirmed',
      reason: null,
    };
    expect(supportedRelevance(a)!.funding).toBeNull();
  });
  it('keeps topical relevance independent from a study-level mismatch', () => {
    const profile = blankProfile();
    profile.study_level = 'masters';
    profile.categories.research = 'priority';
    expect(classifyNotice(research(), profile).level).toBe('important');
    expect(supportedRelevance(research())!.audience!.levels).toContain(
      'undergraduate',
    );
  });

  it.each(['some_activities', 'unknown'] as const)(
    'does not exclude a whole notice from %s audience coverage',
    (scope) => {
      const a = research();
      a.relevance!.audience!.scope = scope;
      const profile = blankProfile();
      profile.study_level = 'masters';
      expect(classifyNotice(a, profile).level).not.toBe('skippable');
    },
  );
  it('does not mistake prospective graduate interest for current graduate-only eligibility', () => {
    const a = research();
    a.eligibility[0].text = 'Anyone considering graduate study may join.';
    a.relevance!.audience!.levels = ['masters'];
    const profile = blankProfile();
    profile.study_level = 'undergraduate';
    expect(supportedRelevance(a)!.audience).toBeNull();
    expect(classifyNotice(a, profile).level).not.toBe('skippable');
  });
  it('rejects omitted doctoral eligibility when a source says current graduate students', () => {
    const a = research();
    a.eligibility[0].text = 'Currently enrolled graduate students only.';
    a.relevance!.audience!.levels = ['masters'];
    const profile = blankProfile();
    profile.study_level = 'doctoral';
    expect(classifyNotice(a, profile).level).not.toBe('skippable');
  });
  it('does not turn an excluded non-student mention into a positive audience restriction', () => {
    const a = research();
    a.eligibility[0].text =
      'Current students only. Non-students cannot participate.';
    a.relevance!.audience!.levels = ['not_student'];
    const profile = blankProfile();
    profile.study_level = 'undergraduate';
    expect(supportedRelevance(a)!.audience).toBeNull();
    expect(classifyNotice(a, profile).level).not.toBe('skippable');
  });
  it('checks study-level propositions without unrelated duplicate-funding negations', () => {
    const a = research();
    a.eligibility[0].text =
      'Currently enrolled undergraduate students; students on leave may participate but are excluded from funding. Duplicate participation is not allowed.';
    const profile = blankProfile();
    profile.study_level = 'masters';
    expect(supportedRelevance(a)!.audience?.levels).toEqual(['undergraduate']);
    expect(classifyNotice(a, profile).rule).toBe(
      'profile-relevance-unresolved',
    );
    profile.study_level = 'undergraduate';
    profile.categories.research = 'priority';
    expect(classifyNotice(a, profile).level).toBe('important');
    expect(classifyNotice(a, profile).explanation).toContain('eligibility');
  });
  it('reports the exact metadata field withheld without relaxing quotation validation', () => {
    const a = research();
    a.relevance!.audience!.source_quote = 'An invented combined quote';
    a.relevance!.topics[0].item_keys = ['fact:missing'];
    const source = supportedRelevance(a)!;
    expect(source.audience).toBeNull();
    expect(source.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'Audience',
          reason: expect.stringContaining('quotation does not occur'),
        }),
        expect.objectContaining({
          field: 'Topic: Research opportunities',
          reason: expect.stringContaining('missing or uncertain'),
        }),
      ]),
    );
    expect(source.incomplete).toBe(true);
  });
  it('does not establish full eligibility when another eligibility fact was not represented', () => {
    const a = research();
    a.relevance!.audience!.other_conditions = false;
    a.eligibility.push(fact('GPA 3.0 required.', '평점 3.0 이상'));
    const profile = blankProfile();
    profile.study_level = 'undergraduate';
    profile.categories.research = 'priority';
    expect(classifyNotice(a, profile).level).toBe('important');
  });
  it('requires all confirmed substantive topics to be explicitly avoided', () => {
    const profile = blankProfile();
    profile.categories.research = 'avoid';
    expect(classifyNotice(research(), profile).level).toBe('potential');
    profile.categories.funding = 'avoid';
    expect(classifyNotice(research(), profile)).toMatchObject({
      level: 'skippable',
      rule: 'explicitly-avoided-optional-topics',
    });
  });
  it.each([true, false])(
    'cannot dismiss unavoided funding omitted from topics (funding metadata %s)',
    (metadataPresent) => {
      const a = research(),
        profile = blankProfile();
      a.relevance!.topics = a.relevance!.topics.filter(
        (topic) => topic.category !== 'funding',
      );
      if (!metadataPresent) a.relevance!.funding = null;
      profile.categories.research = 'avoid';
      expect(classifyNotice(a, profile)).toMatchObject({
        level: 'potential',
        needsCheck: true,
      });
      if (metadataPresent)
        expect(
          supportedRelevance(a)!.topics.map((topic) => topic.category),
        ).toContain('funding');
      else
        expect(supportedRelevance(a)!.issues).toContainEqual(
          expect.objectContaining({ field: 'Topic coverage' }),
        );
    },
  );
  it('Less relevant preserves an independently justified avoided-topic green', () => {
    const a = research(),
      profile = blankProfile();
    profile.categories.research = 'avoid';
    profile.categories.funding = 'avoid';
    const before = structuredClone(a);
    const green = classifyNotice(a, profile);
    expect(green.level).toBe('skippable');
    expect(classifyNotice(a, profile, 'less')).toMatchObject({
      level: 'skippable',
      rule: green.rule,
      needsCheck: false,
    });
    expect(classifyNotice(a, profile, 'less').explanation).toContain(
      green.explanation,
    );
    expect(classifyNotice(a, profile)).toEqual(green);
    expect(a).toEqual(before);
  });
  it('protects an explicit duty for existing participants even when topics are avoided', () => {
    const a = research();
    const profile = blankProfile();
    profile.categories.research = 'avoid';
    profile.categories.funding = 'avoid';
    a.action_flow[0].instruction =
      'Already selected participants must submit their report.';
    expect(classifyNotice(a, profile).level).not.toBe('skippable');
  });
  it('does not describe optional participation as free of conditional follow-up duties', () => {
    const a = research(),
      profile = blankProfile();
    profile.categories.research = 'avoid';
    profile.categories.funding = 'avoid';
    a.action_flow[0].participation = 'conditional';
    a.action_flow[0].condition = 'To receive the second installment';
    const result = classifyNotice(a, profile);
    expect(result.level).toBe('skippable');
    expect(result.needsCheck).toBe(true);
    expect(result.checks).toContain(
      'Some steps apply after joining or selection. Your participation status has not been checked.',
    );
    expect(result.explanation).not.toContain('No stated obligation');
    expect(classifyNotice(a, profile, 'less').level).toBe('skippable');
  });
  it('acknowledges a known study-level mismatch even when conditional duties block green', () => {
    const a = research(),
      profile = blankProfile();
    profile.study_level = 'masters';
    a.action_flow[0].participation = 'conditional';
    a.action_flow[0].condition = 'To receive a later installment';
    expect(classifyNotice(a, profile)).toMatchObject({
      level: 'potential',
      needsCheck: true,
      rule: 'profile-relevance-unresolved',
    });
    expect(classifyNotice(a, profile).explanation).toContain(
      'Unselected categories remain unknown',
    );
    expect(classifyNotice(a, profile, 'less').level).toBe('potential');
  });
  it.each(['partial_or_unknown', 'whole_notice'] as const)(
    'uses source topic coverage %s without guessing omitted topics',
    (scope) => {
      const a = research();
      a.relevance!.topic_scope = scope;
      const profile = blankProfile();
      profile.categories.research = 'avoid';
      profile.categories.funding = 'avoid';
      expect(classifyNotice(a, profile).level === 'skippable').toBe(
        scope === 'whole_notice',
      );
    },
  );
  it.each([
    'uncertain',
    'broken-reference',
    'unquoted',
    'mixed',
    'missing',
    'reason',
    'blank-quote',
  ] as const)('blocks unsafe green for %s evidence', (issue) => {
    const a = research(),
      profile = blankProfile();
    profile.study_level = 'masters';
    profile.categories.research = 'avoid';
    profile.categories.funding = 'avoid';
    if (issue === 'uncertain')
      a.uncertainties.push({
        field: 'Deadline',
        reason: 'Blurry',
        source_quote: null,
      });
    if (issue === 'broken-reference')
      a.relevance!.topics[0].item_keys = ['fact:missing'];
    if (issue === 'unquoted')
      a.relevance!.topics[0].source_quote = 'Not in canonical source';
    if (issue === 'mixed') {
      a.relevance!.opportunity!.kind = 'mixed_or_unknown';
      a.relevance!.audience!.scope = 'some_activities';
    }
    if (issue === 'missing') delete a.relevance;
    if (issue === 'reason') a.relevance!.topics[0].reason = 'Ambiguous';
    if (issue === 'blank-quote') a.relevance!.audience!.source_quote = ' ';
    expect(classifyNotice(a, profile).level === 'skippable').toBe(
      issue === 'uncertain',
    );
  });
  it('never lets disinterest or less-relevant feedback dismiss a source-stated obligation', () => {
    const a = research();
    a.priority_signals[0].kind = 'obligation';
    const profile = blankProfile();
    profile.categories.research = 'avoid';
    profile.categories.funding = 'avoid';
    expect(classifyNotice(a, profile).level).toBe('important');
    expect(classifyNotice(a, profile, 'less').level).toBe('important');
  });
  it('does not raise an explicitly excluded notice when the reader marks it less relevant', () => {
    const a = research();
    a.priority_signals[0].kind = 'obligation';
    a.relevance!.opportunity!.kind = 'obligation_or_change';
    const profile = blankProfile();
    profile.study_level = 'masters';
    expect(classifyNotice(a, profile, 'less').level).toBe('important');
    expect(classifyNotice(a, profile, 'unsure')).toMatchObject({
      level: 'important',
      needsCheck: true,
    });
  });
  it('does not promote source-critical optional deadlines into confirmed personal relevance', () => {
    const profile = blankProfile();
    profile.categories.sports = 'priority';
    expect(classifyNotice(research(), profile).level).toBe('potential');
  });
  it('matches whole keywords and source-backed funding, preserving goal constraints', () => {
    const a = research();
    a.relevance!.audience!.other_conditions = false;
    const ai = fact(
      'AI research projects receive funding.',
      'AI 연구 프로젝트 지원',
    );
    a.requirements.push(ai);
    const profile = blankProfile();
    profile.study_level = 'undergraduate';
    profile.goals = [
      {
        label: 'Paid AI research',
        category: 'research',
        preference: 'priority',
        keywords: ['AI'],
        requires_funding: true,
      },
    ];
    expect(classifyNotice(a, profile).level).toBe('important');
    a.requirements.pop();
    a.requirements.push(fact('Paid training', '유료 교육'));
    expect(classifyNotice(a, profile).level).toBe('potential');
    a.requirements.push(ai);
    a.relevance!.funding = null;
    expect(classifyNotice(a, profile).level).toBe('potential');
  });
  it('lets a matching specific goal refine a broad category and surfaces conflicting rules', () => {
    const a = research();
    a.requirements.push(fact('AI research', 'AI 연구'));
    const profile = blankProfile();
    profile.categories.research = 'priority';
    profile.goals = [
      {
        label: 'Avoid AI',
        category: 'research',
        preference: 'avoid',
        keywords: ['AI'],
        requires_funding: false,
      },
    ];
    expect(classifyNotice(a, profile).level).toBe('potential');
    profile.categories.funding = 'priority';
    expect(classifyNotice(a, profile)).toMatchObject({
      rule: 'conflicting-preferences',
      needsCheck: true,
    });
  });
  it('does not hide unresolved applied preference constraints', () => {
    const a = research();
    a.relevance!.audience!.other_conditions = false;
    const profile = blankProfile();
    profile.categories.research = 'priority';
    profile.study_level = 'undergraduate';
    profile.unresolved = ['Location preference needs manual review.'];
    expect(classifyNotice(a, profile)).toMatchObject({
      level: 'important',
      needsCheck: true,
    });
  });
  it('explains the checked parts without claiming an unchecked city or time matched', () => {
    const a = research(),
      profile = blankProfile();
    profile.goals = [
      {
        label: 'Research in Daejeon after 6 pm',
        category: 'research',
        preference: 'priority',
        keywords: [],
        requires_funding: false,
      },
    ];
    profile.unresolved = ['Daejeon and after 6 pm must be checked manually.'];
    const result = classifyNotice(a, profile);
    expect(result).toMatchObject({
      level: 'important',
      needsCheck: true,
      checks: profile.unresolved,
    });
    expect(result.explanation).toContain(
      'the category “Research opportunities”',
    );
    expect(result.explanation).toContain('partial match');
    expect(result.explanation).not.toMatch(/Daejeon|6 pm/);
    profile.unresolved = [];
    expect(classifyNotice(a, profile).explanation).not.toContain(
      profile.goals[0].label,
    );
  });
  it.each([
    '5% cashback up to 50,000 won',
    '5% cashback up to KRW 50,000',
    'Contest prize: KRW 1,000,000',
    'Cash prize of 1,000,000 won',
    'Best Award: one winning entry receives KRW 1,000,000',
    'A draw for a KRW 5,000 gift certificate.',
  ])('does not match paid research from %s', (text) => {
    const a = research(),
      profile = blankProfile();
    a.benefits[0].text = text;
    profile.goals = [
      {
        label: 'Paid research',
        category: 'research',
        preference: 'priority',
        keywords: [],
        requires_funding: true,
      },
    ];
    expect(supportedRelevance(a)!.funding).toBeNull();
    expect(classifyNotice(a, profile).rule).not.toBe('possible-profile-match');
  });
  it.each(['Research grant: KRW 300,000', 'Research grant: 300,000 won'])(
    'recognizes the same funding semantics regardless of currency wording: %s',
    (text) => {
      const a = research();
      a.benefits[0].text = text;
      expect(supportedRelevance(a)!.funding).not.toBeNull();
    },
  );
  it('checks Korean prize evidence even when English wording only says a payment', () => {
    const a = research();
    a.benefits[0].source_quote = '상금 팀 100만원';
    a.benefits[0].text = 'Team payment: KRW 1,000,000';
    a.relevance!.funding!.source_quote = a.benefits[0].source_quote;
    expect(supportedRelevance(a)!.funding).toBeNull();
    expect(supportedRelevance(a)!.issues).toContainEqual(
      expect.objectContaining({ field: 'Funding or pay' }),
    );
  });
  it('does not flag topic coverage as missing funding for a gift-certificate draw', () => {
    const a = research();
    a.relevance!.topics = a.relevance!.topics.filter(
      (topic) => topic.category !== 'funding',
    );
    a.relevance!.funding = null;
    a.benefits[0].text =
      'A KRW 5,000 Seoul Love Gift Certificate through a draw after completing a survey.';
    a.benefits[0].source_quote = '추첨을 통해 서울사랑상품권 5천원 증정';
    a.relevance!.topics[0].source_quote = a.benefits[0].source_quote;
    expect(supportedRelevance(a)!.issues).not.toContainEqual(
      expect.objectContaining({ field: 'Topic coverage' }),
    );
  });
  it('does not use a keyword mention to establish that a whole topic can be skipped', () => {
    const a = research();
    a.requirements.push(fact('AI tools are not allowed.', 'AI 도구 사용 금지'));
    const profile = blankProfile();
    profile.categories.funding = 'avoid';
    profile.goals = [
      {
        label: 'Avoid AI research',
        category: 'research',
        preference: 'avoid',
        keywords: ['AI'],
        requires_funding: false,
      },
    ];
    expect(classifyNotice(a, profile).level).toBe('potential');
  });
  it('keeps notice feedback explicit and source content unchanged', () => {
    const a = research(),
      before = structuredClone(a),
      profile = blankProfile();
    expect(classifyNotice(a, profile, 'more').rule).toBe(
      'explicit-notice-priority',
    );
    expect(classifyNotice(a, profile, 'less').level).toBe('potential');
    expect(classifyNotice(a, profile, 'unsure')).toMatchObject({
      level: 'potential',
      needsCheck: true,
    });
    expect(a).toEqual(before);
    expect(hasPreferences(profile)).toBe(false);
  });
  it('keeps older saved results valid without inventing metadata', () => {
    const a = research();
    delete a.relevance;
    const saved = parseSavedResult({
      analysis: a,
      debug: null,
      synthetic: false,
    });
    expect(saved.analysis.relevance).toBeUndefined();
    const profile = blankProfile();
    profile.study_level = 'masters';
    expect(classifyNotice(saved.analysis, profile)).toMatchObject({
      needsCheck: true,
      rule: 'profile-metadata-unavailable',
    });
  });
  it('retains source metadata through normalization without altering canonical facts', () => {
    const a = research();
    expect(normalizeAnalysis(a)).toEqual(a);
  });
});

describe('profile contracts and review', () => {
  const suggestion = {
    label: 'AI research',
    category: 'research',
    preference: 'priority' as const,
    keywords: ['AI'],
    requires_funding: true,
    source_text: 'paid AI research',
  };
  it('validates literal source-backed suggestions and rejects invented support', () => {
    expect(
      validateInterpretation('I need paid AI research.', {
        suggestions: [suggestion],
        unresolved: [],
      }).suggestions,
    ).toHaveLength(1);
    expect(() =>
      validateInterpretation('I like events.', {
        suggestions: [suggestion],
        unresolved: [],
      }),
    ).toThrow('supporting words');
  });
  it('rejects unknown profile fields and malformed applied rules', () => {
    expect(
      userProfileSchema.safeParse({ ...blankProfile(), nationality: 'guessed' })
        .success,
    ).toBe(false);
    expect(
      userProfileSchema.safeParse({
        ...blankProfile(),
        goals: [{ ...suggestion, source_text: undefined }],
      }).success,
    ).toBe(false);
    expect(
      userProfileSchema.safeParse({
        ...blankProfile(),
        goals: [
          {
            label: 'Empty',
            category: null,
            keywords: [],
            requires_funding: false,
            preference: 'priority',
          },
        ],
      }).success,
    ).toBe(false);
  });
  it('permits incomplete local drafts but does not activate them', () => {
    const profile = blankProfile();
    profile.drafts = {
      suggestions: [
        {
          ...suggestion,
          label: '',
          keywords: [''],
          category: null,
          source_text: '',
        },
      ],
      unresolved: [],
    };
    expect(userProfileSchema.safeParse(profile).success).toBe(true);
    expect(hasPreferences(profile)).toBe(false);
  });
  it('bounds stored feedback and does not store source photos', () => {
    expect(
      profileStoreSchema.safeParse({
        version: 1,
        profile: blankProfile(),
        feedback: [{ key: 'a'.repeat(64), value: 'more' }],
      }).success,
    ).toBe(true);
    expect(
      profileStoreSchema.safeParse({
        version: 1,
        profile: blankProfile(),
        feedback: [{ key: 'image.jpg', value: 'more' }],
      }).success,
    ).toBe(false);
  });
});
