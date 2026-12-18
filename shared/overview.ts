import { z } from 'zod';
import {
  categorySchema,
  categories,
  hasPreferences,
  studyLevelSchema,
  type UserProfile,
  type Category,
  type Preference,
  type RelevanceFeedback,
} from './profile.js';
import { quotationIssue } from './evidence.js';
import { reconcileOverviewSchedule } from './overviewSchedule.js';
import {
  isFundingBenefit,
  supportsStudyLevelRestriction,
} from './relevance.js';
import type { PriorityDecision } from './priority.js';

export const overviewSectionSchema = z.enum([
  'context',
  'deadlines',
  'eligibility',
  'action_flow',
  'benefits',
  'locations',
  'contact',
  'warnings',
]);
export type OverviewSection = z.infer<typeof overviewSectionSchema>;
export const compactOverviewFactSchema = z.strictObject({
  kind: z.enum(['date', 'time', 'location']),
  text: z.string().trim().min(1).max(80),
  point: z.number().int().min(0).max(5),
});
const compactOverviewFactsSchema = z.array(compactOverviewFactSchema).max(3);
const compactFactOrder = { date: 0, time: 1, location: 2 };
const eligibilityValueSchema = z.strictObject({
  text: z.string().trim().min(1).max(80),
  point: z.number().int().min(0).max(5),
});
const eligibilitySummarySchema = z.strictObject({
  age: eligibilityValueSchema.nullable(),
  citizenship: eligibilityValueSchema.nullable(),
  foreigners: z
    .strictObject({
      allowed: z.boolean(),
      point: z.number().int().min(0).max(5),
    })
    .nullable(),
  education_employment: eligibilityValueSchema.nullable(),
});
const maxScheduleItems = 12;
const overviewScheduleSchema = z
  .array(
    z.strictObject({
      kind: z.enum([
        'application',
        'deadline',
        'event',
        'discount',
        'milestone',
      ]),
      label: z.string().trim().min(1).max(60),
      date: z.string().trim().min(1).max(80),
      time: z.string().trim().min(1).max(60).nullable(),
      source_quote: z.string().trim().min(1).max(400),
    }),
  )
  .max(maxScheduleItems);
export type OverviewScheduleItem = z.infer<
  typeof overviewScheduleSchema
>[number];
const groupingQuote = z.string().trim().min(1).max(160).nullable();
const groupingIdentitySchema = z.strictObject({
  headline: groupingQuote,
  organizer: groupingQuote,
  edition: groupingQuote,
  role: groupingQuote,
  application_window: groupingQuote,
  event_schedule: groupingQuote,
  location: groupingQuote,
});
export const overviewSchema = z.strictObject({
  status: z.enum([
    'readable',
    'not_document',
    'unsupported_language',
    'unreadable',
  ]),
  language: z
    .string()
    .max(12)
    .nullable()
    .describe(
      'One dominant source-language code, e.g. ko for Korean with English terms. Never a combined label like ko,en or mixed. Null only if undetectable.',
    ),
  title: z.string().trim().min(1).max(180),
  // Original-language excerpts used only to identify similar notices.
  grouping_identity: groupingIdentitySchema.nullable().optional(),
  points: z
    .array(
      z.strictObject({
        section: overviewSectionSchema,
        text: z.string().trim().min(1).max(240),
        source_quote: z.string().trim().min(1).max(400),
      }),
    )
    .max(6),
  topics: z
    .array(
      z.strictObject({
        category: categorySchema,
        point: z.number().int().min(0).max(5),
      }),
    )
    .max(8),
  audience: z
    .strictObject({
      levels: z.array(studyLevelSchema).max(4),
      restriction: z.enum([
        'only_listed_levels',
        'open_to_everyone',
        'unknown',
      ]),
      other_conditions: z.boolean(),
      point: z.number().int().min(0).max(5),
    })
    .nullable(),
  purpose: z.enum([
    'opportunity',
    'obligation',
    'change',
    'background',
    'unknown',
  ]),
  purpose_point: z.number().int().min(0).max(5).nullable(),
  coverage: z.enum(['clear', 'limited']),
  follow_up: z.enum([
    'none',
    'present',
    'unknown',
    'optional_steps',
    'existing_duty',
  ]),
  uncertainties: z.array(z.string().trim().min(1).max(240)).max(12),
  compact_facts: compactOverviewFactsSchema.optional(),
  schedule: overviewScheduleSchema.optional(),
  eligibility_summary: eligibilitySummarySchema.nullable().optional(),
});
export type Overview = z.infer<typeof overviewSchema>;
const inferredDateYearSchema = z.strictObject({
  point: z.number().int().min(0).max(5),
  year: z.number().int().min(1900).max(2100),
});
export const inferredReadingSchema = z.strictObject({
  text: z.string().trim().min(1).max(240),
  basis: z.string().trim().min(1).max(400),
  confidence: z.number().min(0).max(1),
  date_year: inferredDateYearSchema.nullable().optional(),
});
// Inferences remain outside confirmed points and cannot supply ranking evidence.
export const overviewReadingSchema = overviewSchema.extend({
  grouping_identity: groupingIdentitySchema.nullable(),
  compact_facts: compactOverviewFactsSchema,
  schedule: overviewScheduleSchema,
  eligibility_summary: eligibilitySummarySchema.nullable(),
  inferences: z
    .array(
      inferredReadingSchema.extend({
        date_year: inferredDateYearSchema.nullable(),
      }),
    )
    .max(4),
  retake_reason: z.string().trim().min(1).max(240).nullable(),
});
export const overviewResultSchema = z.strictObject({
  overview: overviewSchema,
  timing_ms: z.number().nonnegative(),
  inferences: z
    .array(
      inferredReadingSchema.extend({ confidence: z.number().gt(0.95).max(1) }),
    )
    .max(4)
    .optional(),
  retake_reason: z.string().trim().min(1).max(240).nullable().optional(),
});
export type OverviewResult = z.infer<typeof overviewResultSchema>;

function pointIssue(point: Overview['points'][number]): string | null {
  const issue = quotationIssue(point);
  if (issue) return issue;
  // An exclusion quoted with a time limit can wrongly disqualify the entire group
  // if the translation leaves out that limit.
  if (
    point.section === 'eligibility' &&
    /제외|(?:신청|지원|접수)\s*(?:불가|할 수 없)/u.test(point.source_quote) &&
    /\b(?:exclud\w*|ineligible|not eligible|cannot apply|can't apply|may not apply)\b/iu.test(
      point.text,
    )
  ) {
    const years = /최근\s*(\d+)\s*년\s*이내/u.exec(point.source_quote)?.[1];
    const numberWords = [
      'zero',
      'one',
      'two',
      'three',
      'four',
      'five',
      'six',
      'seven',
      'eight',
      'nine',
      'ten',
    ];
    if (years) {
      const word = numberWords[Number(years)];
      const count = word ? `(?:${years}|${word})` : years;
      if (!new RegExp(`\\b${count}[- ]+years?\\b`, 'iu').test(point.text))
        return 'A time limit in the source is missing from the translated exclusion. Check the original eligibility conditions.';
    }
  }
  if (
    /휴학생.*(?:참여|참가).*가능/u.test(point.source_quote) &&
    !/\bleave\b/i.test(point.text) &&
    /\benrolled\b|\bmust\b/i.test(point.text)
  )
    return 'The source allows students on leave, but that exception is missing from this short eligibility statement. Check the full conditions.';
  return null;
}

function quotedAge(text: string, quote: string): boolean {
  const ages = text.match(/\d+/gu);
  if (!ages) return false;
  const expressions = quote
    .normalize('NFKC')
    .match(
      /(?<!\d)\d{1,3}(?:\s*[–—~～-]\s*\d{1,3})?\s*(?:세|살|歳|岁|歲|years?\s+old\b|or\s+(?:older|younger)\b)|(?:\bages?\b\s*:?|\baged\b|\bmust be at least\b)\s*\d{1,3}(?:\s*(?:[–—~-]|to)\s*\d{1,3})?/giu,
    );
  const quoted = new Set(
    expressions?.flatMap((item) => item.match(/\d+/gu) ?? []),
  );
  return ages.every((age) => quoted.has(age));
}

export function normalizeOverview(input: unknown): Overview {
  const value = overviewSchema.parse(input);
  const references = [
    ...value.topics.map((t) => t.point),
    ...(value.audience ? [value.audience.point] : []),
    ...(value.purpose_point === null ? [] : [value.purpose_point]),
  ];
  if (references.some((index) => !value.points[index]))
    throw new Error('The overview refers to missing evidence.');
  value.topics = value.topics.filter(
    (topic, index, topics) =>
      topics.findIndex((other) => other.category === topic.category) === index,
  );
  const metadataIssues: string[] = [];
  const rejectedEligibility = new Set<number>();
  for (const [index, point] of value.points.entries()) {
    if (
      point.section === 'eligibility' &&
      // Time removed from a calculation does not exclude an applicant.
      /제외/u.test(
        point.source_quote.replace(
          /(?:학기|기간|일수)\s*(?:을|를)\s*제외(?:한|하고)/gu,
          '',
        ),
      ) &&
      !pointIssue(point) &&
      !/\b(?:exclud\w*|exclus\w*|except\w*|ineligible|not|cannot|can't|unless)\b/i.test(
        point.text,
      )
    ) {
      point.text =
        'The stated eligibility includes exclusions. Check the full conditions before applying.';
      if (value.audience?.point === index) value.audience = null;
      rejectedEligibility.add(index);
      metadataIssues.push(
        'An eligibility quotation contains an exclusion missing from its English reading. The unverified eligibility claim was withheld.',
      );
    }
  }
  value.topics = value.topics.filter((topic) => {
    if (
      topic.category !== 'funding' ||
      isFundingBenefit(value.points[topic.point])
    )
      return true;
    metadataIssues.push(
      'The short reading did not substantiate a funding/pay topic. Prizes, discounts and cashback are not funding.',
    );
    return false;
  });
  if (
    value.audience &&
    value.points[value.audience.point].section !== 'eligibility'
  ) {
    value.audience = null;
    metadataIssues.push(
      'Eligibility was not established in the short reading. Check the full notice before deciding whether you qualify.',
    );
  }
  if (value.status === 'readable' && !value.points.length)
    throw new Error('The overview has no supported information.');
  if (value.status !== 'readable' && (value.points.length || references.length))
    throw new Error('Unreadable notices cannot contain confident facts.');
  const issues = value.points.flatMap((point) => {
    const issue = pointIssue(point);
    return issue ? [`${point.section}: ${issue}`] : [];
  });
  if (value.eligibility_summary) {
    for (const key of Object.keys(eligibilitySummarySchema.shape) as Array<
      keyof typeof eligibilitySummarySchema.shape
    >) {
      const field = value.eligibility_summary[key];
      if (!field) continue;
      const point = value.points[field.point];
      if (
        !point ||
        point.section !== 'eligibility' ||
        rejectedEligibility.has(field.point) ||
        pointIssue(point)
      )
        value.eligibility_summary[key] = null;
    }
    const age = value.eligibility_summary.age;
    if (age && !quotedAge(age.text, value.points[age.point].source_quote))
      value.eligibility_summary.age = null;
  }
  if (value.compact_facts) {
    const kinds = new Set<string>();
    const date = value.compact_facts.find((fact) => fact.kind === 'date');
    value.compact_facts = value.compact_facts
      .filter((fact) => {
        const point = value.points[fact.point];
        const valid =
          point &&
          point.section ===
            (fact.kind === 'location' ? 'locations' : 'deadlines') &&
          !pointIssue(point) &&
          !quotationIssue({
            text: fact.text,
            source_quote: point.source_quote,
          }) &&
          !kinds.has(fact.kind) &&
          !(fact.kind === 'time' && date && date.point !== fact.point);
        if (!valid) {
          metadataIssues.push(
            'A compact date, time or location could not be matched to its quoted evidence and was withheld. Check the complete source.',
          );
          return false;
        }
        kinds.add(fact.kind);
        return true;
      })
      .sort((a, b) => compactFactOrder[a.kind] - compactFactOrder[b.kind]);
  }
  const schedule = reconcileOverviewSchedule(value, value.schedule ?? []);
  if (value.schedule || schedule.length) {
    const seen = new Set<string>();
    value.schedule = schedule
      .filter((item) => {
        if (
          quotationIssue({ text: item.date, source_quote: item.source_quote })
        ) {
          metadataIssues.push(
            'A schedule date could not be matched to its quoted evidence and was withheld. Check the complete source.',
          );
          return false;
        }
        const key = JSON.stringify([
          item.kind,
          item.label,
          item.date,
          item.time,
        ]).toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, maxScheduleItems);
  }
  value.uncertainties = [
    ...new Set([...value.uncertainties, ...metadataIssues, ...issues]),
  ].slice(0, 12);
  return value;
}

export function readableOverviewPoints(overview: Overview) {
  return overview.points
    .map((point, index) => ({ ...point, index }))
    .filter((point) => !pointIssue(point));
}

export function overviewPoints(
  overview: Overview,
  level: PriorityDecision['level'],
) {
  if (level === 'skippable') return [];
  const readable = readableOverviewPoints(overview);
  const context = readable.find((point) => point.section === 'context');
  const rest = readable.filter((point) => point !== context);
  const ordered = [
    context,
    ...rest.filter((point) => point.section === 'warnings'),
    ...rest.filter((point) => point.section === 'deadlines'),
    ...rest.filter((point) => point.section === 'action_flow'),
    ...rest.filter(
      (point) =>
        !['warnings', 'deadlines', 'action_flow'].includes(point.section),
    ),
  ].filter((point) => point !== undefined);
  if (level === 'important') return ordered.slice(0, 3);
  // The title already identifies the notice; use the one-line preview for a useful fact.
  const primary =
    readable.find((point) => point.section === 'deadlines') ??
    readable.find((point) => point.section === 'action_flow') ??
    readable.find((point) => point.section === 'benefits') ??
    ordered[0];
  return primary ? [primary] : [];
}

export function primaryOverviewCategory(overview: Overview) {
  return overview.topics[0]?.category;
}

/** A first pass is deliberately conservative: absence in a short overview is not evidence of absence. */
export function classifyOverview(
  overview: Overview,
  profile: UserProfile,
  feedback?: RelevanceFeedback,
): PriorityDecision {
  const uncertain =
    overview.status !== 'readable' ||
    overview.coverage !== 'clear' ||
    overview.uncertainties.length > 0;
  const category = primaryOverviewCategory(overview);
  const topicSet = new Set(category ? [category] : []);
  const label = (category: string) =>
    categories.find((item) => item.id === category)!.label;
  const sourcePurpose =
    overview.purpose_point !== null && overview.points[overview.purpose_point];
  const venueRules =
    overview.purpose === 'obligation' &&
    /(?:lab|room|facility).*use (?:guidelines|rules)/iu.test(overview.title) &&
    overview.points.some((point) =>
      /\b(?:lab|room|facility)\b/iu.test(point.text),
    ) &&
    overview.points.some((point) => /이용|사용/u.test(point.source_quote));
  const obligation =
    !venueRules &&
    Boolean(
      sourcePurpose && ['obligation', 'change'].includes(overview.purpose),
    );
  const conditionalFollowup = ['present', 'unknown', 'existing_duty'].includes(
    overview.follow_up,
  );
  const decision = (
    level: PriorityDecision['level'],
    explanation: string,
    rule: string,
    needsCheck = uncertain,
  ): PriorityDecision => ({
    level,
    explanation,
    rule,
    needsCheck,
  });
  const audience = overview.audience;
  const audiencePoint = audience && overview.points[audience.point];
  const hasStudyRestriction =
    overview.status === 'readable' &&
    audience?.restriction === 'only_listed_levels' &&
    audiencePoint?.section === 'eligibility' &&
    !pointIssue(audiencePoint) &&
    supportsStudyLevelRestriction(
      overview.points
        .filter(
          (point) => point.section === 'eligibility' && !pointIssue(point),
        )
        .map((point) => point.text)
        .join('\n'),
      audience.levels,
    ) &&
    !overview.uncertainties.some((issue) =>
      /\b(?:audience|study[ -]levels?|enrollment status|non[- ]students?|who (?:can|may|is eligible)|alternative (?:routes?|eligibility))\b/iu.test(
        issue,
      ),
    );
  const matchesStudyLevel =
    hasStudyRestriction && profile.study_level
      ? audience.levels.includes(profile.study_level)
      : undefined;
  if (
    matchesStudyLevel === false &&
    overview.purpose === 'opportunity' &&
    sourcePurpose &&
    !conditionalFollowup
  )
    return decision(
      'skippable',
      'Your study level is outside the stated eligibility.',
      'overview-study-level-mismatch',
    );
  const eligibilityNeedsCheck =
    !audience ||
    audience.other_conditions ||
    (audience.restriction !== 'open_to_everyone' && matchesStudyLevel !== true);
  const preference = category && profile.categories[category];
  if (category && preference && preference !== 'unset') {
    const level = {
      priority: 'important',
      interested: 'potential',
      avoid: 'skippable',
    } as const;
    const explanation = {
      priority: 'You marked this category as a current priority.',
      interested: 'You marked this category as interesting.',
      avoid: 'You marked this category as usually irrelevant.',
    };
    return decision(
      level[preference],
      `${label(category)}. ${explanation[preference]}`,
      'overview-category-preference',
      uncertain ||
        conditionalFollowup ||
        (preference === 'avoid' && obligation) ||
        feedback === 'unsure' ||
        profile.unresolved.length > 0 ||
        eligibilityNeedsCheck,
    );
  }
  if (feedback === 'more')
    return decision(
      'important',
      'You marked this notice as more relevant. This expresses your priority and does not verify eligibility.',
      'overview-feedback-more',
    );
  if (feedback === 'unsure')
    return decision(
      obligation ? 'important' : 'potential',
      'You marked relevance as uncertain. Check the source before dismissing it.',
      'overview-feedback-unsure',
      true,
    );
  if (feedback === 'less') {
    const base = classifyOverview(overview, profile);
    return base.level === 'skippable'
      ? base
      : decision(
          obligation ? 'important' : 'potential',
          'You marked this notice as less relevant. It remains available; an uncertain or consequential notice is not safe to skip.',
          'overview-feedback-less',
          base.needsCheck,
        );
  }
  if (obligation)
    return decision(
      'important',
      'The notice states a requirement or consequential change. Check its audience before deciding whether it applies to you.',
      'overview-obligation',
    );
  if (profile.unresolved.length)
    return decision(
      'potential',
      'Some of your preferences remain unresolved. Review this notice before dismissing it.',
      'overview-unresolved-profile',
      true,
    );
  if (
    overview.purpose === 'background' &&
    sourcePurpose &&
    topicSet.size === 0 &&
    !overview.points.some(
      (point) =>
        /\b(?:apply|application|recruitment|hiring|scholarship|deadline|eligible|eligibility|register|registration|mandatory|required|must|contact)\b|https?:\/\/|신청|모집|채용|지원자격|필수|문의/iu.test(
          `${point.text} ${point.source_quote}`,
        ) || isFundingBenefit(point),
    ) &&
    overview.points.every((point) => point.section === 'context') &&
    !conditionalFollowup
  )
    return decision(
      'skippable',
      'The readable notice contains only nonessential descriptive background, without an action or substantive condition.',
      'overview-background',
    );
  if (!hasPreferences(profile))
    return decision(
      'potential',
      'Your priorities are not set. This notice has not been established as relevant or irrelevant to you.',
      'overview-blank-profile',
    );
  const searchable = overview.points
    .map((point) => point.text)
    .join('\n')
    .normalize('NFKC')
    .toLocaleLowerCase('en');
  const matches = (word: string) =>
    new RegExp(
      `(?<![\\p{L}\\p{N}])${word
        .normalize('NFKC')
        .toLocaleLowerCase('en')
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`,
      'u',
    ).test(searchable);
  type Match = {
    category: Category | null;
    preference: Preference;
    basis: string;
  };
  const preferences = [...topicSet].flatMap<Match>((category) => {
    const goals = profile.goals.filter(
      (goal) =>
        goal.category === category &&
        goal.keywords.every(matches) &&
        !goal.requires_funding,
    );
    return goals.length
      ? goals.map((goal) => ({
          category,
          preference: goal.preference,
          basis: `${label(category)}${goal.keywords.length ? `; mentions ${goal.keywords.join(', ')}` : ''}`,
        }))
      : [
          {
            category,
            preference: profile.categories[category],
            basis: label(category),
          },
        ];
  });
  for (const goal of profile.goals.filter(
    (goal) =>
      !goal.category &&
      goal.keywords.length &&
      goal.keywords.every(matches) &&
      !goal.requires_funding,
  ))
    preferences.push({
      category: null,
      preference: goal.preference,
      basis: `source mentions ${goal.keywords.join(', ')}`,
    });
  const positive =
    preferences.find((match) => match.preference === 'priority') ??
    preferences.find((match) => match.preference === 'interested');
  if (positive && preferences.some((match) => match.preference === 'avoid'))
    return decision(
      'potential',
      'Your matching preferences conflict. Review the details before deciding.',
      'overview-conflict',
      true,
    );
  if (positive) {
    if (
      profile.goals.some(
        (goal) =>
          goal.requires_funding &&
          (!goal.category || topicSet.has(goal.category)) &&
          goal.keywords.every(matches),
      )
    )
      return decision(
        'potential',
        `Matches ${positive.basis}, but your funding/pay condition needs a full reading. It has not been verified by this overview.`,
        'overview-funding-unchecked',
        true,
      );
    return decision(
      positive.preference === 'priority' ? 'important' : 'potential',
      `Matches your ${positive.preference === 'priority' ? 'priority' : 'interest'}: ${positive.basis}. Topic relevance does not confirm eligibility. Check the stated conditions before applying.`,
      positive.preference === 'priority'
        ? 'overview-priority-match'
        : 'overview-possible-match',
      uncertain || eligibilityNeedsCheck,
    );
  }
  const broadAvoidance = [...topicSet].every(
    (category) =>
      profile.categories[category] === 'avoid' ||
      profile.goals.some(
        (goal) =>
          goal.category === category &&
          goal.preference === 'avoid' &&
          !goal.keywords.length &&
          !goal.requires_funding,
      ),
  );
  if (
    topicSet.size > 0 &&
    broadAvoidance &&
    overview.purpose === 'opportunity' &&
    sourcePurpose &&
    !conditionalFollowup &&
    overview.coverage === 'clear' &&
    !overview.uncertainties.some((issue) =>
      /funding\/pay topic|topic coverage|substantive topics/iu.test(issue),
    ) &&
    !profile.goals.some(
      (goal) =>
        goal.requires_funding ||
        (goal.keywords.length > 0 && !goal.keywords.every(matches)),
    )
  )
    return decision(
      'skippable',
      `The identified optional ${[...topicSet].map(label).join(' and ')} topics, which you marked as usually irrelevant. This is relevance, not a safety or eligibility guarantee. Source warnings remain available.`,
      'overview-avoided-topics',
    );
  if (topicSet.size > 0 && broadAvoidance)
    return decision(
      'potential',
      conditionalFollowup
        ? 'These topics match your usually irrelevant choices, but the notice includes information for existing participants or applicants. Your participation status is unknown; check the details before skipping it.'
        : 'These topics match your usually irrelevant choices, but some source or preference conditions remain unchecked. A safe exclusion has not been established.',
      'overview-avoidance-needs-review',
      true,
    );
  return decision(
    'potential',
    'No confirmed personal match or safe exclusion was established. Unselected categories remain unknown.',
    'overview-unresolved',
  );
}
