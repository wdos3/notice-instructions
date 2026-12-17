import { classifyOverview } from '../shared/overview';
import { classifyNotice, type PriorityDecision } from '../shared/priority';
import type { ProfileStore, UserProfile } from '../shared/profile';
import { overviewTiming } from './overviewDate';
import type { PosterStatus } from './posterStatus';
import type { InboxEntry } from './useNoticeInbox';

export type PosterPriority = {
  decision: PriorityDecision;
  status: PosterStatus;
};

const priorityOrder = { important: 0, potential: 1, skippable: 2 };

export function assessPosterGroup(
  copies: readonly InboxEntry[],
  profile: UserProfile,
  feedbackEntries: ProfileStore['feedback'],
  now: Date,
) {
  const readings = copies
    .flatMap((entry) => {
      if (!entry.overview) return [];
      const reading = entry.overview;
      const feedback = feedbackEntries.find(
        ({ key }) => key === entry.feedbackKey,
      )?.value;
      const decision = classifyOverview(reading.overview, profile, feedback);
      const detailed =
        entry.result &&
        classifyNotice(entry.result.analysis, profile, feedback);
      const hasRequirement =
        detailed &&
        Object.values(detailed.items).some(
          ({ rule }) =>
            rule === 'stated-obligation' || rule === 'stated-change',
        );
      // The same poster uses one relevance decision. A newly verified requirement can raise it.
      const priority = hasRequirement
        ? {
            ...decision,
            level: 'important' as const,
            explanation:
              'The detailed reading found a stated requirement or consequential change. Check whether it applies to you.',
            rule: 'poster-stated-requirement',
          }
        : decision;
      return [
        {
          entry,
          timing: overviewTiming(reading, entry.uploadedOn, now),
          decision: {
            ...priority,
            needsCheck:
              priority.needsCheck ||
              Boolean(
                entry.retakeReason ||
                reading.overview.uncertainties.length ||
                reading.inferences?.some((item) => !item.date_year) ||
                detailed?.needsCheck,
              ),
          },
          pointCount: reading.overview.points.length,
        },
      ];
    })
    .sort(
      (a, b) =>
        priorityOrder[a.decision.level] - priorityOrder[b.decision.level] ||
        Number(Boolean(a.entry.retakeReason)) -
          Number(Boolean(b.entry.retakeReason)) ||
        Number(a.decision.needsCheck) - Number(b.decision.needsCheck) ||
        b.pointCount - a.pointCount,
    );

  const highest = readings[0];
  if (!highest) return undefined;
  const primary =
    readings.find(({ timing }) => timing.hasEndDate && !timing.expired) ??
    readings.find(({ timing }) => timing.expired) ??
    highest;
  const decision = {
    ...highest.decision,
    needsCheck: highest.decision.needsCheck || primary.decision.needsCheck,
  };
  const status: PosterStatus =
    decision.level !== 'skippable' && primary.timing.expired
      ? 'expired'
      : decision.level;
  return { entry: primary.entry, timing: primary.timing, decision, status };
}
