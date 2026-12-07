import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CalendarClock,
  ChevronRight,
  CircleAlert,
  Clock3,
  Expand,
  Info,
  LoaderCircle,
  MapPin,
} from 'lucide-react';
import {
  overviewPoints,
  readableOverviewPoints,
  type OverviewSection,
} from '../../shared/overview';
import { priorityLabels, type PriorityDecision } from '../../shared/priority';
import { supplementalOverviewPoints } from '../../shared/noticeGroups';
import type { InboxEntry } from '../useNoticeInbox';
import { overviewDate } from '../overviewDate';

export function NoticeOverviewCard({
  entry,
  decision,
  needsCheck,
  source,
  disabled,
  loading,
  now,
  onOpen,
  onPreview,
  onCancel,
  retakeControls,
  relatedNotices,
  relatedEntries = [],
  onRemove,
  focusRequest,
  onFocusHandled,
}: {
  entry: InboxEntry;
  decision: PriorityDecision;
  needsCheck: boolean;
  source?: InboxEntry;
  disabled: boolean;
  loading: boolean;
  now: Date;
  onOpen: (target?: OverviewSection, source?: InboxEntry) => void;
  onPreview: () => void;
  onCancel: () => void;
  retakeControls: ReactNode;
  relatedNotices?: ReactNode;
  relatedEntries?: readonly InboxEntry[];
  onRemove: () => void;
  focusRequest?: { id: string };
  onFocusHandled: (request: { id: string }) => void;
}) {
  const article = useRef<HTMLElement>(null);
  const [sourceOpen, setSourceOpen] = useState(false);
  const sourcePanelId = useId();
  useEffect(() => {
    const target = article.current;
    if (!focusRequest || !target) return;
    // A card can sit inside both a bundle and the skipped-notices section.
    for (
      let parent = target.parentElement;
      parent;
      parent = parent.parentElement
    ) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'start' });
    onFocusHandled(focusRequest);
  }, [focusRequest, onFocusHandled]);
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
    ...(fallback && fallback.index !== summary?.index ? [fallback] : []),
    ...(location ? [location] : []),
  ];
  const facts = overview.compact_facts?.length
    ? overview.compact_facts.map((fact) => ({
        ...fact,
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
        target: point.section,
        point: point.index,
      }));
  const showSummary =
    summary &&
    summary.text.toLocaleLowerCase() !== overview.title.toLocaleLowerCase() &&
    (decision.level === 'important' ||
      summary.section === 'warnings' ||
      facts.length === 0);
  const warnings = [
    ...new Set([
      ...overview.uncertainties,
      ...(entry.result?.analysis.uncertainties.map((item) => item.reason) ??
        []),
    ]),
  ];
  const inferences = entry.overview!.inferences ?? [];
  const supplemental = supplementalOverviewPoints(
    entry,
    relatedEntries,
    (item) => item.overview!.overview,
  );
  const category = overview.topics[0]?.category;
  const topic = category ? category[0].toUpperCase() + category.slice(1) : null;
  return (
    <article
      ref={article}
      tabIndex={-1}
      className={`inbox-card inbox-${decision.level}`}
      data-priority={decision.level}
      aria-label={overview.title}
    >
      <div className="inbox-card-header">
        <div className="inbox-badges">
          <span className="inbox-badge">
            {decision.level === 'important' ? (
              <CircleAlert size={14} aria-hidden="true" />
            ) : (
              <Info size={14} aria-hidden="true" />
            )}
            {priorityLabels[decision.level]}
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
          {decision.level !== 'skippable' && showSummary && (
            <p className="inbox-summary">{summary.text}</p>
          )}
        </div>
      </div>
      {decision.level !== 'skippable' && facts.length > 0 && (
        <ul className="inbox-facts" aria-label="Key notice facts">
          {facts.map((fact) => {
            const isDate = fact.kind === 'date' || fact.kind === 'schedule';
            const dateYear = isDate
              ? inferences.find((item) => item.date_year?.point === fact.point)
                  ?.date_year?.year
              : undefined;
            const time = facts.find(
              (item) => item.kind === 'time' && item.point === fact.point,
            );
            const date = isDate
              ? overviewDate(
                  fact.text,
                  entry.uploadedOn,
                  now,
                  dateYear,
                  time?.text,
                )
              : null;
            const daysLeft = date?.daysLeft ?? null;
            const Icon = date?.deadline
              ? CalendarClock
              : isDate
                ? CalendarDays
                : fact.kind === 'time'
                  ? Clock3
                  : fact.kind === 'location'
                    ? MapPin
                    : Info;
            return (
              <li key={fact.kind}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onOpen(fact.target)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span className="inbox-fact-value">
                    <span>{date?.text ?? fact.text}</span>{' '}
                    {(date?.expired || daysLeft !== null) && (
                      <span className="inbox-deadline-badge">
                        {date?.expired
                          ? 'Expired'
                          : daysLeft === 0
                            ? 'Due today'
                            : daysLeft === 1
                              ? '1 day left'
                              : `${daysLeft} days left`}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {decision.level !== 'skippable' && supplemental.length > 0 && (
        <div className="inbox-supplemental">
          <h4>From related posters</h4>
          <ul className="inbox-facts" aria-label="Details from related posters">
            {supplemental.map(({ item, point }) => (
              <li key={`${item.id}:${point.index}`}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onOpen(point.section, item)}
                >
                  <Info size={16} aria-hidden="true" />
                  <span>{point.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {entry.retakeReason && retakeControls}
      {relatedNotices}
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
        {decision.level !== 'skippable' && (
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
        {overview.audience ? (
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
        {!relatedNotices && (
          <button
            type="button"
            className="text-button"
            aria-label={`Remove ${entry.file.name}`}
            onClick={onRemove}
            disabled={loading}
          >
            Remove poster
          </button>
        )}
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
      {entry.error && (
        <p role="alert" className="inbox-check">
          {entry.error}
        </p>
      )}
    </article>
  );
}
