import type {
  ActionStep,
  Analysis,
  Deadline,
  Fact,
  PrioritySignal,
} from './schema.js';
import { personalizeNotice } from './relevance.js';
import type { UserProfile, RelevanceFeedback } from './profile.js';

export type PriorityLevel = 'important' | 'potential' | 'skippable';
export interface PriorityDecision {
  level: PriorityLevel;
  explanation: string;
  needsCheck: boolean;
  rule: string;
}
export interface NoticePriority extends PriorityDecision {
  items: Record<string, PriorityDecision>;
  ruleVersion: string;
  personalized?: boolean;
}

export const priorityRuleVersion = 'notice-evidence-v1';

type PriorityItem = Fact | Deadline | ActionStep;
type ItemEntry = {
  key: string;
  item: PriorityItem;
  backgroundAllowed: boolean;
};

function entries(analysis: Analysis): ItemEntry[] {
  const facts = [
    ...analysis.deadlines,
    ...analysis.locations,
    ...analysis.eligibility,
    ...analysis.requirements,
    ...analysis.documents_required,
    ...analysis.benefits,
    ...analysis.warnings,
    ...Object.values(analysis.contact).filter((item) => item !== null),
  ];
  return [
    ...analysis.action_flow.map((item) => ({
      key: `action:${item.id}`,
      item,
      backgroundAllowed: false,
    })),
    ...facts.map((item) => ({
      key: `fact:${item.id}`,
      item,
      backgroundAllowed: false,
    })),
    ...[
      ...analysis.additional_information,
      ...analysis.extracted_information,
    ].map((item) => ({
      key: `fact:${item.id}`,
      item,
      backgroundAllowed: true,
    })),
  ];
}

function supported(item: PriorityItem): boolean {
  const quotes =
    'source_quotes' in item ? item.source_quotes : [item.source_quote];
  return (
    item.certainty === 'confirmed' &&
    item.reason === null &&
    quotes.some((quote) => quote.trim())
  );
}

function signalTargets(signal: PrioritySignal, entry: ItemEntry) {
  return entry.key.startsWith('action:')
    ? signal.action_ids.includes(entry.item.id)
    : signal.fact_ids.includes(entry.item.id);
}

function classifyItem(
  entry: ItemEntry,
  signals: PrioritySignal[],
): PriorityDecision {
  if (!supported(entry.item))
    return {
      level: 'potential',
      explanation:
        'This reading needs checking. Uncertain information is not treated as safe to skip.',
      needsCheck: true,
      rule: 'uncertain-evidence',
    };
  const matching = signals.filter((signal) => signalTargets(signal, entry));
  const valid = matching.filter(
    (signal) =>
      signal.certainty === 'confirmed' &&
      signal.reason === null &&
      signal.source_quote.trim(),
  );
  const obligation = valid.find((signal) => signal.kind === 'obligation');
  if (obligation)
    return {
      level: 'important',
      explanation:
        'The source states a requirement for its audience. Check whether that audience includes you.',
      needsCheck: false,
      rule: 'stated-obligation',
    };
  if (valid.some((signal) => signal.kind === 'consequential_change'))
    return {
      level: 'important',
      explanation:
        'The source states a consequential change for affected people. Check whether you are affected.',
      needsCheck: false,
      rule: 'stated-change',
    };
  if ('importance' in entry.item && entry.item.importance === 'critical')
    return {
      level: 'important',
      explanation:
        'This is a critical date or action if you participate or are affected by this notice.',
      needsCheck: false,
      rule: 'critical-detail',
    };
  const needsCheck = matching.some((signal) => !valid.includes(signal));
  if (
    entry.backgroundAllowed &&
    !needsCheck &&
    valid.length > 0 &&
    valid.every((signal) => signal.kind === 'background')
  )
    return {
      level: 'skippable',
      explanation:
        'The source presents this as nonessential background. It can be skipped when deciding what action to take.',
      needsCheck: false,
      rule: 'supported-background',
    };
  return {
    level: 'potential',
    explanation: needsCheck
      ? 'Its importance could not be established reliably. Check the source before dismissing it.'
      : 'This may help you decide whether to participate. Personal relevance and eligibility have not been checked.',
    needsCheck,
    rule: needsCheck ? 'uncertain-priority' : 'relevance-unchecked',
  };
}

/** Source priority remains available independently of optional personal relevance. */
export function classifyNotice(
  analysis: Analysis,
  profile?: UserProfile,
  feedback?: RelevanceFeedback,
): NoticePriority {
  const itemEntries = entries(analysis);
  const supportedEntries = new Map(
    itemEntries.map((entry) => [entry.key, supported(entry.item)]),
  );
  // Normalized API results have already checked these references. Recheck here so
  // direct UI/test callers cannot use a broken signal to lower an item's priority.
  const signals = analysis.priority_signals.map((signal) => {
    const targets = [
      ...signal.fact_ids.map((id) => `fact:${id}`),
      ...signal.action_ids.map((id) => `action:${id}`),
    ];
    return targets.length && targets.every((key) => supportedEntries.get(key))
      ? signal
      : {
          ...signal,
          certainty: 'uncertain' as const,
          reason: signal.reason || 'The referenced evidence needs checking.',
        };
  });
  const items = Object.fromEntries(
    itemEntries.map((entry) => [entry.key, classifyItem(entry, signals)]),
  );
  const values = Object.values(items);
  const needsCheck =
    analysis.status !== 'readable' ||
    analysis.uncertainties.length > 0 ||
    analysis.quality.assessment !== 'good' ||
    analysis.quality.issues.length > 0 ||
    values.some((item) => item.needsCheck) ||
    signals.some(
      (signal) =>
        signal.certainty !== 'confirmed' ||
        signal.reason !== null ||
        !signal.source_quote.trim(),
    );
  const level: PriorityLevel = values.some((item) => item.level === 'important')
    ? 'important'
    : values.length > 0 &&
        !needsCheck &&
        values.every((item) => item.level === 'skippable')
      ? 'skippable'
      : 'potential';
  const explanation =
    level === 'important'
      ? 'The notice contains a stated requirement, consequential change, or critical date/action for its audience. This does not confirm that it applies to you.'
      : level === 'skippable'
        ? 'Only source-supported nonessential background was extracted. No personal relevance judgment has been made.'
        : needsCheck
          ? 'Some information or its importance needs checking. The notice is not classified as safe to skip.'
          : 'This notice may be useful or relevant. Your interests and eligibility have not been checked.';
  return personalizeNotice(
    analysis,
    {
      level,
      explanation,
      needsCheck,
      rule: 'highest-supported-priority',
      items,
      ruleVersion: priorityRuleVersion,
    },
    profile,
    feedback,
  );
}
