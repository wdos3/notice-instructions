import { z } from 'zod';
import {
  categorySchema,
  studyLevelSchema,
  hasPreferences,
  categories,
  studyLevels,
  type UserProfile,
  type RelevanceFeedback,
  type Category,
} from './profile.js';
import type { Analysis, Fact, Deadline, ActionStep } from './schema.js';
import type { NoticePriority, PriorityDecision } from './priority.js';

const evidence = {
  item_keys: z
    .array(z.string().regex(/^(fact|action):[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/))
    .min(1)
    .max(20),
  source_quote: z.string().min(1).max(1600),
  certainty: z.enum(['confirmed', 'uncertain']),
  reason: z.string().min(1).max(1600).nullable(),
};
export const relevanceSchema = z.strictObject({
  topic_scope: z.enum(['whole_notice', 'partial_or_unknown']),
  topics: z
    .array(z.strictObject({ category: categorySchema, ...evidence }))
    .max(8),
  audience: z
    .strictObject({
      levels: z.array(studyLevelSchema).max(4),
      scope: z.enum(['whole_notice', 'some_activities', 'unknown']),
      restriction: z.enum([
        'only_listed_levels',
        'open_to_everyone',
        'unknown',
      ]),
      other_conditions: z.boolean(),
      ...evidence,
    })
    .nullable(),
  opportunity: z
    .strictObject({
      kind: z.enum([
        'optional_only',
        'obligation_or_change',
        'mixed_or_unknown',
      ]),
      ...evidence,
    })
    .nullable(),
  funding: z.strictObject(evidence).nullable(),
});
export type SourceRelevance = z.infer<typeof relevanceSchema>;
type Item = Fact | Deadline | ActionStep;
export function relevanceItems(analysis: Analysis): Map<string, Item> {
  const facts = [
    ...analysis.deadlines,
    ...analysis.locations,
    ...analysis.eligibility,
    ...analysis.requirements,
    ...analysis.documents_required,
    ...analysis.benefits,
    ...analysis.warnings,
    ...analysis.additional_information,
    ...analysis.extracted_information,
    ...Object.values(analysis.contact).filter((item) => item !== null),
  ];
  return new Map<string, Item>([
    ...facts.map((item) => [`fact:${item.id}`, item] as const),
    ...analysis.action_flow.map((item) => [`action:${item.id}`, item] as const),
  ]);
}
const compact = (text: string) => text.replace(/\s+/gu, '');
export function supportedRelevance(analysis: Analysis) {
  const metadata = analysis.relevance;
  if (!metadata) return null;
  const items = relevanceItems(analysis);
  function valid(
    claim: Pick<
      SourceRelevance['topics'][number],
      keyof typeof evidence
    > | null,
  ): boolean {
    if (
      !claim ||
      !claim.source_quote.trim() ||
      claim.certainty !== 'confirmed' ||
      claim.reason !== null ||
      /\.{3}|…/u.test(claim.source_quote)
    )
      return false;
    const targets = claim.item_keys.map((key) => items.get(key));
    return (
      targets.every(
        (item) =>
          item && item.certainty === 'confirmed' && item.reason === null,
      ) &&
      targets.some((item) => {
        const quotes =
          item &&
          ('source_quotes' in item ? item.source_quotes : [item.source_quote]);
        return quotes?.some((quote) =>
          compact(quote).includes(compact(claim.source_quote)),
        );
      })
    );
  }
  const audience = metadata.audience;
  let audienceValid = valid(audience);
  // A model tag alone cannot exclude a reader; check canonical eligibility too.
  const audienceText = analysis.eligibility
    .filter((item) => audience?.item_keys.includes(`fact:${item.id}`))
    .map((item) => item.text.toLocaleLowerCase('en'))
    .join(' ');
  if (audienceValid && audience?.restriction === 'only_listed_levels') {
    const texts = audienceText;
    const levels = new Set<string>();
    if (/\bundergraduates?\b/u.test(texts)) levels.add('undergraduate');
    if (/\bmaster(?:s|’s|'s)?\b/u.test(texts)) levels.add('masters');
    if (/\bdoctoral\b|\bph\.?d\b/u.test(texts)) levels.add('doctoral');
    if (/\bgraduate students?\b/u.test(texts)) {
      levels.add('masters');
      levels.add('doctoral');
    }
    if (
      /\bnon[- ]students?\b|\bnot (?:currently )?(?:a )?student\b/u.test(texts)
    )
      levels.add('not_student');
    audienceValid =
      /\benrolled\b|\bcurrent(?:ly)?\b|\bonly\b|\brestricted\b/u.test(texts) &&
      levels.size > 0 &&
      levels.size === new Set(audience.levels).size &&
      audience.levels.every((level) => levels.has(level)) &&
      !/\bexpected\b|\bprospective\b|\bconsidering\b|\bgraduating\b/u.test(
        texts,
      ) &&
      !/\bnot\b|\bexcept\b|\bexcluding\b|\bineligible\b|\bcannot\b|\bcan't\b|\bneither\b/u.test(
        texts.replace(
          /\bnot (?:currently )?(?:a )?students?\b/gu,
          'nonstudent',
        ),
      );
  }
  if (audienceValid && audience?.restriction === 'open_to_everyone')
    audienceValid =
      /\banyone\b|\beveryone\b|\bopen to all\b|\bno eligibility restrictions\b/u.test(
        audienceText,
      ) && audience.levels.length === 0;
  const fundingValid =
    valid(metadata.funding) &&
    analysis.benefits.some(
      (item) =>
        metadata.funding?.item_keys.includes(`fact:${item.id}`) &&
        /\bfund(?:ing|ed|s)?\b|\bscholarships?\b|\bgrants?\b|\bstipends?\b|\bsalar(?:y|ies)\b|\bpaid\b|\bpay\b|\bfinancial\b|(?:\bKRW\b|\bUSD\b|₩|\$|€)\s*[\d,]/iu.test(
          item.text,
        ) &&
        !/\bunpaid\b|\bno (?:funding|pay|salary|stipend)\b|\bnot (?:funded|paid)\b|\bwithout pay\b|\bfree admission\b|\bfree participation\b/iu.test(
          item.text,
        ),
    );
  return {
    topic_scope: metadata.topic_scope,
    topics: metadata.topics.filter(valid),
    audience:
      audienceValid && audience
        ? {
            ...audience,
            other_conditions:
              audience.other_conditions ||
              analysis.eligibility.some(
                (item) => !audience.item_keys.includes(`fact:${item.id}`),
              ),
          }
        : null,
    opportunity: valid(metadata.opportunity) ? metadata.opportunity : null,
    funding: fundingValid ? metadata.funding : null,
    incomplete:
      metadata.topics.some((topic) => !valid(topic)) ||
      Boolean(metadata.audience && !audienceValid) ||
      Boolean(metadata.opportunity && !valid(metadata.opportunity)) ||
      Boolean(metadata.funding && !fundingValid),
  };
}

export function personalizeNotice(
  analysis: Analysis,
  base: NoticePriority,
  profile?: UserProfile,
  feedback?: RelevanceFeedback,
): NoticePriority {
  if ((!profile || !hasPreferences(profile)) && !feedback) return base;
  const source = supportedRelevance(analysis);
  const ruleVersion = 'personal-relevance-v1';
  const decision = (
    level: PriorityDecision['level'],
    explanation: string,
    rule: string,
    needsCheck = base.needsCheck,
  ): NoticePriority => ({
    ...base,
    level,
    explanation,
    rule,
    needsCheck:
      needsCheck ||
      Boolean(source?.incomplete) ||
      source?.opportunity?.kind === 'mixed_or_unknown' ||
      Boolean(profile?.unresolved.length),
    ruleVersion,
    personalized: true,
  });
  const obligation =
    Object.values(base.items).some((item) =>
      ['stated-obligation', 'stated-change'].includes(item.rule),
    ) || source?.opportunity?.kind === 'obligation_or_change';
  if (feedback === 'more')
    return decision(
      'important',
      'You marked this notice as more relevant. This expresses your priority; it does not verify eligibility.',
      'explicit-notice-priority',
    );
  const audience = source?.audience;
  let eligible: 'yes' | 'no' | 'unknown' = 'unknown';
  if (audience?.scope === 'whole_notice') {
    if (
      audience.restriction === 'open_to_everyone' &&
      !audience.other_conditions
    )
      eligible = 'yes';
    if (
      audience.restriction === 'only_listed_levels' &&
      audience.levels.length &&
      profile?.study_level
    ) {
      eligible = audience.levels.includes(profile.study_level)
        ? audience.other_conditions
          ? 'unknown'
          : 'yes'
        : 'no';
    }
  }
  const clear = Boolean(
    source &&
    !base.needsCheck &&
    !source.incomplete &&
    source.topics.length > 0 &&
    source.topic_scope === 'whole_notice' &&
    !profile?.unresolved.length,
  );
  if (feedback === 'unsure')
    return decision(
      obligation && !(eligible === 'no' && clear) ? base.level : 'potential',
      'You marked personal relevance as uncertain. Check the source and eligibility before dismissing it.',
      'explicit-notice-feedback',
      true,
    );
  if (eligible === 'no' && clear)
    return decision(
      'skippable',
      `The notice is restricted to ${audience!.levels.map((level) => studyLevels.find((item) => item.id === level)!.label).join(' or ')}. Your study level is ${studyLevels.find((item) => item.id === profile!.study_level)!.label}; it does not match.`,
      'confirmed-audience-exclusion',
    );
  if (feedback === 'less')
    return decision(
      obligation ? base.level : 'potential',
      obligation
        ? 'Your feedback is saved. The source contains a requirement or consequential change, so it is not treated as safe to skip.'
        : 'You marked this notice as less relevant. It remains available; this does not change preferences for other notices.',
      'explicit-notice-feedback',
    );
  if (!source)
    return decision(
      base.level,
      'Your priorities are set, but this result does not contain enough verified audience and topic information to check personal relevance.',
      'profile-metadata-unavailable',
      true,
    );
  const topics = new Set(source.topics.map((topic) => topic.category));
  let matched: Array<{
    preference: string;
    label: string;
    category: Category | null;
    specific?: boolean;
  }> = [];
  for (const category of topics) {
    const preference = profile?.categories[category];
    if (preference && preference !== 'unset')
      matched.push({
        preference,
        label: categories.find((item) => item.id === category)!.label,
        category,
      });
  }
  const searchable = [...relevanceItems(analysis).values()]
    .filter((item) => item.certainty === 'confirmed' && item.reason === null)
    .map((item) =>
      'instruction' in item
        ? item.instruction
        : 'display_text' in item
          ? item.display_text
          : item.text,
    )
    .join('\n')
    .normalize('NFKC')
    .toLocaleLowerCase('en');
  const keywordMatch = (word: string) => {
    const escaped = word
      .normalize('NFKC')
      .toLocaleLowerCase('en')
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(
      `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
      'u',
    ).test(searchable);
  };
  for (const goal of profile?.goals ?? []) {
    if (goal.category && !topics.has(goal.category)) continue;
    if (!goal.category && !goal.keywords.length) continue;
    if (
      !goal.keywords.every(keywordMatch) ||
      (goal.requires_funding && !source.funding)
    )
      continue;
    if (goal.category)
      matched = matched.filter(
        (match) => match.specific || match.category !== goal.category,
      );
    matched.push({
      preference: goal.preference,
      label: goal.label,
      category: goal.category,
      specific: true,
    });
  }
  if (
    matched.some((match) => match.preference === 'avoid') &&
    matched.some(
      (match) =>
        match.preference === 'priority' || match.preference === 'interested',
    )
  )
    return decision(
      obligation ? base.level : 'potential',
      'Your confirmed preferences point in different directions for this notice. Review the details before deciding.',
      'conflicting-preferences',
      true,
    );
  const positive =
    matched.find((match) => match.preference === 'priority') ??
    matched.find((match) => match.preference === 'interested');
  if (positive) {
    if (obligation)
      return decision(
        base.level,
        `This matches “${positive.label}”. The notice also contains a source-stated requirement or change; check that it applies to you.`,
        'profile-match-with-obligation',
        base.needsCheck || eligible === 'unknown',
      );
    if (
      positive.preference === 'priority' &&
      eligible === 'yes' &&
      source.opportunity?.kind === 'optional_only' &&
      !source.incomplete &&
      !profile?.unresolved.length
    )
      return decision(
        'important',
        `This matches your current priority “${positive.label}” and the source-supported audience criteria. It is an opportunity, not an obligation.`,
        'confirmed-priority-opportunity',
      );
    return decision(
      'potential',
      `This matches “${positive.label}”. ${profile?.unresolved.length ? 'Some of your preferences are not automatically represented.' : eligible === 'unknown' ? 'Eligibility has not been fully established.' : 'You can review the details before deciding to participate.'}`,
      'possible-profile-match',
      base.needsCheck ||
        eligible === 'unknown' ||
        Boolean(profile?.unresolved.length),
    );
  }
  const allAvoided =
    topics.size > 0 &&
    [...topics].every(
      (category) =>
        profile?.categories[category] === 'avoid' ||
        profile?.goals.some(
          (goal) =>
            goal.preference === 'avoid' &&
            goal.category === category &&
            !goal.keywords.length &&
            !goal.requires_funding,
        ),
    );
  if (
    allAvoided &&
    clear &&
    !obligation &&
    source.opportunity?.kind === 'optional_only'
  )
    return decision(
      'skippable',
      `This optional notice covers ${[...topics].map((category) => categories.find((item) => item.id === category)!.label).join(' and ')}, which you marked as usually irrelevant. No stated obligation or unresolved important reading was found.`,
      'explicitly-avoided-optional-topics',
    );
  if (matched.some((match) => match.preference === 'avoid') && !obligation)
    return decision(
      'potential',
      'This matches a preference you marked as usually irrelevant, but the whole notice has not been established as safe to skip.',
      'partial-avoidance',
      base.needsCheck || eligible === 'unknown',
    );
  if (source.incomplete)
    return decision(
      base.level,
      'Some audience or topic information needs checking. Your profile cannot establish that this notice can be skipped.',
      'uncertain-profile-evidence',
      true,
    );
  return decision(
    obligation ? base.level : 'potential',
    obligation
      ? 'The notice contains a requirement or consequential change. Your preferences do not establish that it can be ignored.'
      : 'No confirmed preference match or exclusion was established. Unselected categories remain unknown, not unwanted.',
    'profile-relevance-unresolved',
    base.needsCheck || eligible === 'unknown',
  );
}
