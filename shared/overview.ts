import { z } from 'zod';
import {
  categorySchema,
  categories,
  hasPreferences,
  studyLevelSchema,
  studyLevels,
  type UserProfile,
  type Category,
  type Preference,
  type RelevanceFeedback,
} from './profile.js';
import { quotationIssue } from './evidence.js';
import { isFundingBenefit } from './relevance.js';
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
  follow_up: z.enum(['none', 'present', 'unknown']),
  uncertainties: z.array(z.string().trim().min(1).max(240)).max(12),
});
export type Overview = z.infer<typeof overviewSchema>;
export const overviewResultSchema = z.strictObject({
  overview: overviewSchema,
  timing_ms: z.number().nonnegative(),
});
export type OverviewResult = z.infer<typeof overviewResultSchema>;

function pointIssue(point: Overview['points'][number]): string | null {
  const issue = quotationIssue(point);
  if (issue) return issue;
  if (
    /휴학생.*(?:참여|참가).*가능/u.test(point.source_quote) &&
    !/\bleave\b/i.test(point.text) &&
    /\benrolled\b|\bmust\b/i.test(point.text)
  )
    return 'The source allows students on leave, but that exception is missing from this short eligibility statement. Check the full conditions.';
  return null;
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
  value.uncertainties = [
    ...new Set([...value.uncertainties, ...metadataIssues, ...issues]),
  ].slice(0, 12);
  return value;
}

export function overviewPoints(
  overview: Overview,
  level: PriorityDecision['level'],
) {
  if (level === 'skippable') return [];
  const readable = overview.points
    .map((point, index) => ({ ...point, index }))
    .filter((point) => !pointIssue(point));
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
  const topicSet = new Set(overview.topics.map((topic) => topic.category));
  const label = (category: string) =>
    categories.find((item) => item.id === category)!.label;
  const sourcePurpose =
    overview.purpose_point !== null && overview.points[overview.purpose_point];
  const obligation = Boolean(
    sourcePurpose && ['obligation', 'change'].includes(overview.purpose),
  );
  const conditionalFollowup =
    overview.follow_up !== 'none' ||
    overview.points.some(
      (point) =>
        /\bafter (?:using|joining|winning|selection|participating)\b|\bif (?:selected|accepted|awarded)\b|\bresults? report\b|\bwinning team\b|\bselected (?:entrants?|participants?)\b|\binterviews?\b|\bDCAT\b|\bprobation\b/iu.test(
          point.text,
        ) ||
        /이용\s*후|결과보고서|수상자|선정\s*후|면접|DCAT|수습/u.test(
          point.source_quote,
        ),
    );
  const decision = (
    level: PriorityDecision['level'],
    explanation: string,
    rule: string,
    needsCheck = uncertain,
  ): PriorityDecision => ({
    level: level === 'skippable' && needsCheck ? 'potential' : level,
    explanation,
    rule,
    needsCheck,
  });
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
  if (uncertain)
    return decision(
      'potential',
      'Some source information needs checking. A short or unclear reading cannot establish that this notice is safe to skip.',
      'overview-uncertain',
      true,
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
    const audience = overview.audience;
    const audienceText = audience
      ? overview.points[audience.point].text.toLowerCase()
      : '';
    const open =
      audience?.restriction === 'open_to_everyone' &&
      /\banyone\b|\beveryone\b|\bopen to all\b/.test(audienceText);
    const levelLabel = profile.study_level
      ? studyLevels.find((level) => level.id === profile.study_level)!.label
      : null;
    const levelWords: Record<string, RegExp> = {
      undergraduate: /undergraduate/,
      masters: /master|graduate student/,
      doctoral: /doctoral|ph\.?d|graduate student/,
      not_student: /non[- ]student|not (?:currently )?(?:a )?student/,
    };
    const restricted =
      audience?.restriction === 'only_listed_levels' &&
      profile.study_level &&
      audience.levels.includes(profile.study_level) &&
      levelWords[profile.study_level].test(audienceText) &&
      !/prospective|expected|considering|except|excluding|ineligible|cannot|can't/.test(
        audienceText,
      );
    const eligible = Boolean(
      audience && !audience.other_conditions && (open || restricted),
    );
    if (
      positive.preference === 'priority' &&
      eligible &&
      overview.purpose === 'opportunity'
    )
      return decision(
        'important',
        `Matches your priority: ${positive.basis}. The stated audience ${open ? 'is open to everyone' : `includes ${levelLabel}`}; other application details are available on request.`,
        'overview-priority-match',
      );
    return decision(
      'potential',
      `Matches your preference: ${positive.basis}. ${eligible ? 'Open details to check the full conditions.' : 'Your eligibility has not been fully established.'}`,
      'overview-possible-match',
      !eligible,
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
    !profile.goals.some(
      (goal) =>
        goal.requires_funding ||
        (goal.keywords.length > 0 && !goal.keywords.every(matches)),
    )
  )
    return decision(
      'skippable',
      `The clear first pass identifies only optional ${[...topicSet].map(label).join(' and ')} topics, which you marked as usually irrelevant. You can still open the source or request full details.`,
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
