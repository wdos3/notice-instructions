import { useEffect, useRef, type ReactNode } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CalendarClock,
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
  type Overview,
  type OverviewSection,
} from '../../shared/overview';
import { priorityLabels, type PriorityDecision } from '../../shared/priority';
import type { InboxEntry } from '../useNoticeInbox';

function priorityNote(decision: PriorityDecision, overview: Overview) {
  if (overview.follow_up === 'existing_duty')
    return 'Existing participants: check your duties.';
  switch (decision.rule) {
    case 'overview-obligation':
    case 'profile-match-with-obligation':
      return 'Requirement or change.';
    case 'overview-priority-match':
    case 'confirmed-priority-opportunity':
      return 'Matches a current priority.';
    case 'overview-possible-match':
    case 'possible-profile-match':
      return 'Possible match; check the conditions.';
    case 'overview-funding-unchecked':
      return 'Your funding condition needs checking.';
    case 'overview-feedback-more':
    case 'explicit-notice-priority':
      return 'You marked this as more relevant.';
    case 'overview-feedback-less':
      return 'You marked this as less relevant.';
    case 'overview-feedback-unsure':
      return 'You marked relevance as uncertain.';
    case 'explicit-notice-feedback':
      return 'Your relevance feedback is applied.';
    case 'overview-conflict':
    case 'conflicting-preferences':
      return 'Your matching preferences conflict.';
    case 'overview-background':
      return 'General background information.';
    case 'overview-avoided-topics':
    case 'explicitly-avoided-optional-topics':
      return 'Topics you marked usually irrelevant.';
    case 'overview-avoidance-needs-review':
    case 'partial-avoidance':
      return 'Check participation and conditions.';
    case 'overview-unresolved-profile':
      return 'Some preferences still need checking.';
    case 'overview-blank-profile':
      return overview.follow_up === 'optional_steps'
        ? 'Optional participation.'
        : 'Your priorities are not set.';
    default:
      return decision.level === 'important'
        ? 'Important information; check who it applies to.'
        : 'Relevance not yet established.';
  }
}

export function NoticeOverviewCard({
  entry,
  decision,
  needsCheck,
  source,
  disabled,
  loading,
  onOpen,
  onPreview,
  onCancel,
  retakeControls,
  relatedNotices,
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
  onOpen: (target?: OverviewSection) => void;
  onPreview: () => void;
  onCancel: () => void;
  retakeControls: ReactNode;
  relatedNotices?: ReactNode;
  onRemove: () => void;
  focusRequest?: { id: string };
  onFocusHandled: (request: { id: string }) => void;
}) {
  const article = useRef<HTMLElement>(null);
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
            const dateYear =
              fact.kind === 'date' || fact.kind === 'schedule'
                ? inferences.find(
                    (item) => item.date_year?.point === fact.point,
                  )?.date_year?.year
                : undefined;
            const Icon =
              fact.kind === 'date'
                ? CalendarDays
                : fact.kind === 'time'
                  ? Clock3
                  : fact.kind === 'location'
                    ? MapPin
                    : fact.kind === 'schedule'
                      ? CalendarClock
                      : Info;
            return (
              <li key={fact.kind}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onOpen(fact.target)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>
                    {fact.text}
                    {dateYear && (
                      <>
                        {' '}
                        <small className="inbox-inferred-year">
                          {dateYear} · year inferred
                        </small>
                      </>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {entry.retakeReason && retakeControls}
      {relatedNotices}
      <div className="inbox-card-footer">
        <p className="inbox-priority-note">
          {priorityNote(decision, overview)}
        </p>
        {decision.level !== 'skippable' && (
          <button
            className="text-button inbox-details-button"
            type="button"
            disabled={disabled}
            onClick={() => onOpen()}
          >
            View details <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
      <details className="inbox-source-details">
        <summary>
          Source &amp; checks{warnings.length ? ` (${warnings.length})` : ''}
        </summary>
        <div className="inbox-source-content">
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
      </details>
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
