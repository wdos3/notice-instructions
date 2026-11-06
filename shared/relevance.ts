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
    .max(20)
    .describe(
      'Existing canonical fact:ID or action:ID keys. The following quote must occur verbatim in at least one of these referenced items.',
    ),
  source_quote: z
    .string()
    .min(1)
    .max(1600)
    .describe(
      'Copy one complete passage from a referenced canonical item exactly. Do not concatenate separate facts or use a headline absent from the referenced quotations.',
    ),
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
  funding: z
    .strictObject(evidence)
    .nullable()
    .describe(
      'Evidence from canonical benefits for scholarship, grant, research budget, stipend or pay. Null for cashback, discounts, contest prizes, free goods or absent pay information.',
    ),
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
export function isFundingBenefit(
  item: Pick<Fact, 'text' | 'source_quote'>,
): boolean {
  return (
    /\bfund(?:ing|ed|s)?\b|\bscholarships?\b|\bgrants?\b|\bstipends?\b|\bsalar(?:y|ies)\b|\bpaid\b|\bpay\b|\bfinancial (?:aid|support)\b|\bresearch (?:budget|support)\b|(?:\bKRW\b|\bUSD\b|₩|\$|€)\s*[\d,]|[\d,]+\s*(?:won|KRW|USD)\b/iu.test(
      item.text,
    ) &&
    !/\bunpaid\b|\bno (?:funding|pay|salary|stipend)\b|\bnot (?:funded|paid)\b|\bwithout pay\b|\bfree admission\b|\bfree participation\b|\bcashback\b|\bcash back\b|\bpayback\b|\bdiscount\b|\bprizes?\b|\blottery\b|\bdraw(?:ing)?\b|\bgift (?:certificates?|cards?)\b|\bwinning entr(?:y|ies)\b|\b(?:best|excellence|grand) award\b/iu.test(
      item.text,
    ) &&
    !/상금|페이백|캐시백|할인|추첨|상품권/u.test(item.source_quote)
  );
}
export function supportedRelevance(analysis: Analysis) {
  const metadata = analysis.relevance;
  if (!metadata) return null;
  const items = relevanceItems(analysis);
  function evidenceIssue(
    claim: Pick<
      SourceRelevance['topics'][number],
      keyof typeof evidence
    > | null,
  ): string | null {
    if (!claim) return null;
    if (
      !claim.source_quote.trim() ||
      claim.certainty !== 'confirmed' ||
      claim.reason !== null ||
      /\.{3}|…/u.test(claim.source_quote)
    )
      return (
        claim.reason ||
        'The relevance claim is not supported by a confident, complete quotation.'
      );
    const targets = claim.item_keys.map((key) => items.get(key));
    if (
      !targets.length ||
      !targets.every(
        (item) =>
          item && item.certainty === 'confirmed' && item.reason === null,
      )
    )
      return 'A referenced source fact or action is missing or uncertain.';
    return targets.some((item) => {
      const quotes =
        item &&
        ('source_quotes' in item ? item.source_quotes : [item.source_quote]);
      return quotes?.some((quote) =>
        compact(quote).includes(compact(claim.source_quote)),
      );
    })
      ? null
      : 'The quotation does not occur in any referenced source fact or action.';
  }
  const issues: Array<{ field: string; reason: string }> = [];
  function valid(claim: Parameters<typeof evidenceIssue>[0], field: string) {
    const reason = evidenceIssue(claim);
    if (reason) issues.push({ field, reason });
    return Boolean(claim && !reason);
  }
  const topics = metadata.topics.filter((topic) =>
    valid(
      topic,
      `Topic: ${categories.find((item) => item.id === topic.category)!.label}`,
    ),
  );
  const opportunityValid = valid(metadata.opportunity, 'Participation');
  const audience = metadata.audience;
  let audienceValid = valid(audience, 'Audience');
  const audienceEvidenceValid = audienceValid;
  // A model tag alone cannot exclude a reader; check canonical eligibility too.
  const audienceText = analysis.eligibility
    .filter((item) => audience?.item_keys.includes(`fact:${item.id}`))
    .map((item) => item.text.toLocaleLowerCase('en'))
    .join(' ');
  if (audienceValid && audience?.restriction === 'only_listed_levels') {
    // Ignore unrelated exclusions (for example duplicate funding), while keeping
    // negations or prospective status in study-level statements conservative.
    const texts = audienceText
      .split(/(?<=[.;!?])\s+|\n+/u)
      .filter((text) =>
        /\bundergraduates?\b|\bmaster(?:s|’s|'s)?\b|\bdoctoral\b|\bph\.?d\b|\bgraduate students?\b|\bnon[- ]students?\b|\bnot (?:currently )?(?:a )?students?\b/u.test(
          text,
        ),
      )
      .join(' ');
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
      /\benrolled\b|\bcurrent(?:ly)?\b|\bonly\b|\brestricted\b|\bundergraduate students?\b/u.test(
        texts,
      ) &&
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
  if (audienceEvidenceValid && !audienceValid)
    issues.push({
      field: 'Audience',
      reason:
        'The referenced eligibility wording does not confirm the stated study-level restriction.',
    });
  const fundingEvidenceValid = valid(metadata.funding, 'Funding or pay');
  const fundingValid =
    fundingEvidenceValid &&
    analysis.benefits.some(
      (item) =>
        metadata.funding?.item_keys.includes(`fact:${item.id}`) &&
        isFundingBenefit(item),
    );
  if (fundingEvidenceValid && !fundingValid)
    issues.push({
      field: 'Funding or pay',
      reason:
        'The cited benefit does not establish funding or pay. Cashback, discounts and contest prizes do not qualify.',
    });
  // Reuse an already validated funding claim rather than trusting a separate
  // topic list to repeat it. No new source content or audience claim is added.
  if (fundingValid && !topics.some((topic) => topic.category === 'funding'))
    topics.push({ category: 'funding', ...metadata.funding! });
  if (
    !topics.some((topic) => topic.category === 'funding') &&
    analysis.benefits.some(isFundingBenefit)
  )
    issues.push({
      field: 'Topic coverage',
      reason:
        'The source includes a funding benefit, but the verified topics do not cover funding. Topic coverage is incomplete.',
    });
  return {
    topic_scope: metadata.topic_scope,
    topics,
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
    opportunity: opportunityValid ? metadata.opportunity : null,
    funding: fundingValid ? metadata.funding : null,
    incomplete: issues.length > 0,
    issues,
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
  const ruleVersion = 'personal-relevance-v2';
  const conditionalActions = analysis.action_flow.some(
    (item) => item.participation === 'conditional',
  );
  const checks = [
    ...new Set([
      ...(profile?.unresolved ?? []),
      ...(source?.issues.map((issue) => `${issue.field}: ${issue.reason}`) ??
        []),
      ...(conditionalActions
        ? [
            'Some steps apply after joining or selection. Your participation status has not been checked.',
          ]
        : []),
    ]),
  ];
  const decision = (
    level: PriorityDecision['level'],
    explanation: string,
    rule: string,
    needsCheck = base.needsCheck,
  ): NoticePriority => {
    const requiresCheck =
      needsCheck ||
      Boolean(source?.incomplete) ||
      source?.opportunity?.kind === 'mixed_or_unknown' ||
      checks.length > 0;
    return {
      ...base,
      level: level === 'skippable' && requiresCheck ? 'potential' : level,
      explanation,
      rule,
      needsCheck: requiresCheck,
      ruleVersion,
      personalized: true,
      checks,
    };
  };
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
    !profile?.unresolved.length &&
    !conditionalActions,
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
  if (eligible === 'no')
    return decision(
      obligation ? base.level : 'potential',
      'The stated study-level restriction does not match your profile. Other checks remain unresolved, so this is not classified as safe to skip.',
      'audience-exclusion-needs-review',
      true,
    );
  if (feedback === 'less') {
    const withoutFeedback = personalizeNotice(analysis, base, profile);
    if (withoutFeedback.level === 'skippable')
      return {
        ...withoutFeedback,
        personalized: true,
        ruleVersion,
        explanation: `You marked this notice as less relevant. ${withoutFeedback.explanation}`,
      };
    return decision(
      obligation ? withoutFeedback.level : 'potential',
      obligation
        ? 'Your feedback is saved. The source contains a requirement or consequential change, so it is not treated as safe to skip.'
        : 'You marked this notice as less relevant. It remains available; this does not change preferences for other notices.',
      'explicit-notice-feedback',
      withoutFeedback.needsCheck,
    );
  }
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
    basis: string;
    category: Category | null;
    specific?: boolean;
  }> = [];
  for (const category of topics) {
    const preference = profile?.categories[category];
    if (preference && preference !== 'unset')
      matched.push({
        preference,
        basis: `the category “${categories.find((item) => item.id === category)!.label}”`,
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
      basis: [
        ...(goal.category
          ? [
              `the category “${categories.find((item) => item.id === goal.category)!.label}”`,
            ]
          : []),
        ...(goal.keywords.length
          ? [
              `source mentions of ${goal.keywords.map((word) => `“${word}”`).join(' and ')}`,
            ]
          : []),
        ...(goal.requires_funding
          ? [
              'stated funding or pay (eligibility and payment conditions still apply)',
            ]
          : []),
      ].join(', '),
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
        `Your preference checks matched ${positive.basis}. The source also states a requirement or change; check whether it applies to you.`,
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
        `Your priority checks matched ${positive.basis} and the stated audience criteria. It is an opportunity, not an obligation.`,
        'confirmed-priority-opportunity',
      );
    return decision(
      'potential',
      `Your preference checks matched ${positive.basis}. ${profile?.unresolved.length ? 'Other preferences remain unchecked; this is a partial match.' : eligible === 'unknown' ? 'Eligibility has not been fully established.' : 'Other conditions in goal names have not been verified.'}`,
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
      `This optional notice covers ${[...topics].map((category) => categories.find((item) => item.id === category)!.label).join(' and ')}, which you marked as usually irrelevant. The checked source contains no obligation, conditional follow-up action or unresolved reading.`,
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
