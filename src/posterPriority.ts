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
      return [
        {
          entry,
          timing: overviewTiming(reading, entry.uploadedOn, now),
          decision: {
            ...decision,
            needsCheck:
              decision.needsCheck ||
              Boolean(
                entry.retakeReason ||
                reading.overview.uncertainties.length ||
                reading.inferences?.some((item) => !item.date_year) ||
                detailed?.needsCheck,
              ),
          },
          qualityNeedsCheck: Boolean(
            entry.retakeReason ||
            reading.overview.uncertainties.length ||
            reading.overview.coverage !== 'clear',
          ),
          pointCount: reading.overview.points.length,
        },
      ];
    })
    .sort(
      (a, b) =>
        priorityOrder[a.decision.level] - priorityOrder[b.decision.level] ||
        Number(Boolean(a.entry.retakeReason)) -
          Number(Boolean(b.entry.retakeReason)) ||
        Number(a.qualityNeedsCheck) - Number(b.qualityNeedsCheck) ||
        b.pointCount - a.pointCount,
    );

  if (!readings.length) return undefined;
  const primary =
    readings.find(({ timing }) => timing.hasEndDate && !timing.expired) ??
    readings.find(({ timing }) => timing.expired) ??
    readings[0];
  const { decision } = primary;
  const status: PosterStatus =
    decision.level !== 'skippable' && primary.timing.expired
      ? 'expired'
      : decision.level;
  return { entry: primary.entry, timing: primary.timing, decision, status };
}
