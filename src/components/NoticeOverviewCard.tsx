import { useId, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CalendarClock,
  ChevronRight,
  Clock3,
  Expand,
  Info,
  LoaderCircle,
  MapPin,
  Users,
} from 'lucide-react';
import {
  overviewPoints,
  readableOverviewPoints,
  type Overview,
  type OverviewSection,
} from '../../shared/overview';
import { supplementalOverviewPoints } from '../../shared/noticeGroups';
import type { InboxEntry } from '../useNoticeInbox';
import type { overviewTiming } from '../overviewDate';
import { posterStatuses, type PosterStatus } from '../posterStatus';

function isRestriction(
  point: { section: OverviewSection; index: number },
  audience: Overview['audience'],
) {
  return (
    point.section === 'eligibility' &&
    !(
      audience?.point === point.index &&
      audience.restriction === 'open_to_everyone' &&
      !audience.other_conditions
    )
  );
}

export function NoticeOverviewCard({
  entry,
  status,
  needsCheck,
  source,
  disabled,
  loading,
  timing,
  onOpen,
  onPreview,
  onCancel,
  retakeControls,
  relatedEntries = [],
  readingsDiffer,
  onRemove,
}: {
  entry: InboxEntry;
  status: PosterStatus;
  needsCheck: boolean;
  source?: InboxEntry;
  disabled: boolean;
  loading: boolean;
  timing: ReturnType<typeof overviewTiming>;
  onOpen: (target?: OverviewSection, source?: InboxEntry) => void;
  onPreview: () => void;
  onCancel: () => void;
  retakeControls: ReactNode;
  relatedEntries?: readonly InboxEntry[];
  readingsDiffer: boolean;
  onRemove: () => void;
}) {
  const [sourceOpen, setSourceOpen] = useState(false);
  const sourcePanelId = useId();
  const overview = entry.overview!.overview;
  const candidates = readableOverviewPoints(overview);
  const summary =
    candidates.find((point) => point.section === 'warnings') ??
    candidates.find((point) => point.section === 'context');
  const fallback = overviewPoints(overview, 'potential')[0];
  const location = candidates.find(
    (point) => point.section === 'locations' && point.index !== fallback?.index,
  );
  const fallbackPoints = [
    ...(fallback &&
    fallback.section !== 'eligibility' &&
    fallback.index !== summary?.index
      ? [fallback]
      : []),
    ...(location ? [location] : []),
  ];
  const compact = overview.compact_facts ?? [];
  const compactDate = compact.find(({ kind }) => kind === 'date');
  const matchingTime = compact.find(
    ({ kind, point }) => kind === 'time' && point === compactDate?.point,
  );
  const compactFacts = compact.length
    ? compact
        .filter((fact) => fact !== matchingTime)
        .map((fact) => ({
          ...fact,
          time: fact === compactDate ? matchingTime?.text : undefined,
          target:
            fact.kind === 'location'
              ? ('locations' as const)
              : ('deadlines' as const),
        }))
    : fallbackPoints.map((point) => ({
        kind:
          point.section === 'deadlines'
            ? 'schedule'
            : point.section === 'locations'
              ? 'location'
              : 'detail',
        text: `${point.text}${/[.!?]$/.test(point.text) ? '' : '.'}`,
        time: undefined,
        target: point.section,
      }));
  const restrictions = candidates.filter((point) =>
    isRestriction(point, overview.audience),
  );
  const needsEligibilityCheck = overview.points.some(
    (point, index) =>
      isRestriction({ ...point, index }, overview.audience) &&
      !restrictions.some((restriction) => restriction.index === index),
  );
  const facts = [
    ...timing.schedule.map(({ item, date, pastDateLabel }) => ({
      kind: 'date',
      text: `${item.label}: ${date.text}`,
      time: item.time,
      target: 'deadlines' as const,
      date,
      pastDateLabel,
    })),
    ...compactFacts.flatMap((fact) => {
      const isDate = fact.kind === 'date' || fact.kind === 'schedule';
      if (timing.schedule.length && (isDate || fact.kind === 'time')) return [];
      const date = isDate ? timing.date : null;
      return [
        {
          ...fact,
          text: date?.text ?? fact.text,
          date,
          pastDateLabel: isDate ? timing.pastDateLabel : null,
        },
      ];
    }),
    ...restrictions.map(({ text }) => ({
      kind: 'restriction',
      text,
      time: undefined,
      target: 'eligibility' as const,
      date: null,
      pastDateLabel: null,
    })),
    ...(needsEligibilityCheck
      ? [
          {
            kind: 'restriction',
            text: 'Check the original poster for complete eligibility conditions.',
            time: undefined,
            target: 'eligibility' as const,
            date: null,
            pastDateLabel: null,
          },
        ]
      : []),
  ].filter(({ kind }) => status !== 'skippable' || kind === 'restriction');
  const showSummary =
    summary &&
    summary.text.toLocaleLowerCase() !== overview.title.toLocaleLowerCase() &&
    (status === 'important' ||
      status === 'expired' ||
      summary.section === 'warnings' ||
      facts.length === 0);
  const warnings = [
    ...new Set([
      ...(readingsDiffer
        ? ['Readings of the copies differ. Check the original photo.']
        : []),
      ...overview.uncertainties,
      ...(entry.result?.analysis.uncertainties.map((item) => item.reason) ??
        []),
    ]),
  ];
  const inferences = entry.overview!.inferences ?? [];
  const errors = new Set(
    [entry, ...relatedEntries].flatMap((item) => item.error ?? []),
  );
  const supplemental = supplementalOverviewPoints(
    entry,
    relatedEntries,
    (item) => item.overview!.overview,
  ).filter(({ item, point }) =>
    point.section === 'eligibility'
      ? isRestriction(point, item.overview!.overview.audience)
      : status !== 'skippable',
  );
  const category = overview.topics[0]?.category;
  const topic = category ? category[0].toUpperCase() + category.slice(1) : null;
  const { Icon: StatusIcon, label: statusLabel } = posterStatuses[status];
  return (
    <article
      className={`inbox-card inbox-${status}`}
      data-priority={status}
      aria-label={overview.title}
    >
      <div className="inbox-card-header">
        <div className="inbox-badges">
          <span className="inbox-badge">
            <StatusIcon size={14} aria-hidden="true" />
            {statusLabel}
          </span>
          {needsCheck && (
            <span className="inbox-check inbox-check-label">
              Needs checking
            </span>
          )}
        </div>
        {topic && <span className="inbox-topic">{topic}</span>}
      </div>
      <div
        className={`inbox-card-intro${showSummary ? '' : ' inbox-title-only'}`}
      >
        <button
          type="button"
          className="notice-photo-button inbox-thumbnail"
          aria-label={`Enlarge photo: ${overview.title}`}
          aria-haspopup="dialog"
          onClick={onPreview}
        >
          <img src={entry.thumbnailUrl} alt="" />
          <Expand size={14} aria-hidden="true" />
        </button>
        <div className="inbox-card-body">
          <h3>
            <button
              className="inbox-title"
              type="button"
              disabled={disabled}
              onClick={() => onOpen()}
            >
              {overview.title}
            </button>
          </h3>
          {status !== 'skippable' && showSummary && (
            <p className="inbox-summary">{summary.text}</p>
          )}
        </div>
      </div>
      {facts.length > 0 && (
        <ul className="inbox-facts" aria-label="Key notice facts">
          {facts.map((fact, index) => {
            const isDate = fact.kind === 'date' || fact.kind === 'schedule';
            const { date, pastDateLabel } = fact;
            const daysLeft = date?.daysLeft ?? null;
            const Icon = date?.deadline
              ? CalendarClock
              : isDate
                ? CalendarDays
                : fact.kind === 'time'
                  ? Clock3
                  : fact.kind === 'location'
                    ? MapPin
                    : fact.kind === 'restriction'
                      ? Users
                      : Info;
            return (
              <li key={`${fact.kind}:${index}`}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onOpen(fact.target)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span className="inbox-fact-value">
                    <span>
                      {fact.text}
                      {fact.time &&
                        !fact.text.includes(fact.time) &&
                        ` · ${fact.time}`}
                    </span>{' '}
                    {(date?.expired || daysLeft !== null) && (
                      <span
                        className="inbox-deadline-badge"
                        data-expired={pastDateLabel === 'Expired' || undefined}
                      >
                        {pastDateLabel ??
                          (daysLeft === 0
                            ? 'Due today'
                            : daysLeft === 1
                              ? '1 day left'
                              : `${daysLeft} days left`)}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {supplemental.length > 0 && (
        <ul className="inbox-facts" aria-label="Additional notice facts">
          {supplemental.map(({ item, point }) => (
            <li key={`${item.id}:${point.index}`}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onOpen(point.section, item)}
              >
                {point.section === 'eligibility' ? (
                  <Users size={16} aria-hidden="true" />
                ) : (
                  <Info size={16} aria-hidden="true" />
                )}
                <span>{point.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {entry.retakeReason && retakeControls}
      <div className="inbox-card-footer">
        <button
          type="button"
          className="inbox-card-action"
          aria-expanded={sourceOpen}
          aria-controls={sourcePanelId}
          onClick={() => setSourceOpen((open) => !open)}
        >
          <ChevronRight
            className="inbox-source-chevron"
            size={15}
            aria-hidden="true"
          />
          <span>
            Source &amp; checks{warnings.length ? ` (${warnings.length})` : ''}
          </span>
        </button>
        {status !== 'skippable' && (
          <button
            className="inbox-card-action"
            type="button"
            disabled={disabled}
            onClick={() => onOpen()}
          >
            <span>View details</span>{' '}
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
      <div
        id={sourcePanelId}
        className="inbox-source-content"
        hidden={!sourceOpen}
      >
        {warnings.map((issue, index) => (
          <p className="inbox-check" key={index}>
            {issue}
          </p>
        ))}
        {overview.audience || restrictions.length > 0 ? (
          <p>Eligibility: check the stated conditions.</p>
        ) : (
          <p>Eligibility was not established in this overview.</p>
        )}
        {inferences.map((item, index) => (
          <p className="inbox-check" key={index}>
            Inferred reading: {item.text}
            <small>
              Estimated confidence {(item.confidence * 100).toFixed(1)}% ·{' '}
              {item.basis}
            </small>
          </p>
        ))}
        {(timing.date?.assumedYear ||
          timing.schedule.some(({ date }) => date.assumedYear)) && (
          <p className="inbox-check">
            For a date without a printed year, UniVis uses the year nearest to
            your upload when the date appears to be recent. Check the original
            if the notice is older.
          </p>
        )}
        {inferences.length > 0 && (
          <p>
            Confidence is a model estimate. Inferences do not determine
            priority.
          </p>
        )}
        <p className="muted">
          {entry.result
            ? 'Full reading available in this session.'
            : 'Short first reading · Full instructions are generated when opened.'}
        </p>
        <p className="inbox-source-name">
          {entry.label} · {source?.file.name ?? entry.file.name}
        </p>
        <img
          className="inbox-source"
          src={entry.url}
          alt="Source image for this notice"
        />
        {source && (
          <details>
            <summary>Original board photo</summary>
            <img
              className="inbox-source"
              src={source.url}
              alt="Source board photograph for this poster"
            />
          </details>
        )}
        {overview.points.map((point, index) => (
          <blockquote key={index}>
            {point.text}
            <small lang={overview.language ?? undefined}>
              {point.source_quote}
            </small>
          </blockquote>
        ))}
        {timing.schedule
          .filter(
            ({ item }) =>
              !overview.points.some(
                (point) => point.source_quote === item.source_quote,
              ),
          )
          .map(({ item, date }, index) => (
            <blockquote key={`${item.label}:${index}`}>
              {item.label}: {date.text}
              {item.time && ` · ${item.time}`}
              <small lang={overview.language ?? undefined}>
                {item.source_quote}
              </small>
            </blockquote>
          ))}
        <button
          type="button"
          className="text-button"
          aria-label={`Remove ${entry.file.name}`}
          onClick={onRemove}
          disabled={loading}
        >
          Remove poster
        </button>
      </div>
      {loading && (
        <div className="processing-state" role="status">
          <LoaderCircle className="spin" size={20} aria-hidden="true" />
          <span>Preparing full instructions…</span>
          <button type="button" className="text-button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
      {[...errors].map((error) => (
        <p key={error} role="alert" className="inbox-check">
          {error}
        </p>
      ))}
    </article>
  );
}
