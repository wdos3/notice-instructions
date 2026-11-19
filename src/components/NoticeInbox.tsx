import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CircleAlert,
  Info,
  LoaderCircle,
  Upload,
  X,
} from 'lucide-react';
import type { ComparisonResult, PublicConfig } from '../../shared/schema';
import {
  classifyOverview,
  overviewPoints,
  type OverviewSection,
} from '../../shared/overview';
import type { ProfileStore, UserProfile } from '../../shared/profile';
import { classifyNotice, type PriorityLevel } from '../../shared/priority';
import {
  useNoticeInbox,
  type InboxEntry,
  type OpenInboxNotice,
} from '../useNoticeInbox';
import { MAX_UPLOAD_BYTES } from '../imageUpload';
import { CameraCapture } from './CameraCapture';
import { PhotoEditor } from './PhotoEditor';

const labels: Record<PriorityLevel, string> = {
  important: 'Important',
  potential: 'Potentially important',
  skippable: 'Can be skipped',
};
const weights: Record<PriorityLevel, number> = {
  important: 0,
  potential: 1,
  skippable: 2,
};
const matchedRules = new Set([
  'overview-possible-match',
  'overview-funding-unchecked',
  'possible-profile-match',
]);
const lowerRelevanceRules = new Set([
  'overview-avoidance-needs-review',
  'overview-feedback-less',
  'partial-avoidance',
  'audience-exclusion-needs-review',
]);
const sectionLabels: Record<OverviewSection, string> = {
  context: 'About this notice',
  deadlines: 'Dates',
  eligibility: 'Eligibility',
  action_flow: 'Steps',
  benefits: 'Benefits',
  locations: 'Location',
  contact: 'Contact',
  warnings: 'Warnings',
};

function entryStatus(entry: InboxEntry) {
  if (entry.result && !entry.overview) return 'Full reading ready';
  if (entry.state === 'reading')
    return entry.sourceId ? 'Reading overview…' : 'Finding posters…';
  const labels: Record<InboxEntry['state'], string> = {
    selected: 'Image ready',
    queued: 'Waiting',
    reading: '',
    ready: 'Overview ready',
    detected: 'Posters separated',
    retake: 'New photo needed',
    failed: 'Could not read',
    cancelled: 'Cancelled',
  };
  return labels[entry.state];
}

export function NoticeInbox({
  config,
  offline,
  profile,
  feedbackEntries,
  active,
  onOpen,
  onComparison,
  onEditProfile,
}: {
  config: PublicConfig | null;
  offline: boolean;
  profile: UserProfile;
  active: boolean;
  feedbackEntries: ProfileStore['feedback'];
  onOpen: (notice: OpenInboxNotice) => void;
  onComparison: (comparison: ComparisonResult, file: File) => void;
  onEditProfile: () => void;
}) {
  const [filter, setFilter] = useState('all');
  const [topic, setTopic] = useState('all');
  const [frozenOrder, setFrozenOrder] = useState<string[] | null>(null);
  const [camera, setCamera] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const replacementInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [model, setModel] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const cameraButton = useRef<HTMLButtonElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const announcedResults = useRef(false);
  const {
    entries,
    adding,
    error,
    detailId,
    addFiles,
    remove,
    stop,
    open,
    start,
    retry,
    applyAdjustment,
    replace,
    dismissError,
    cancelDetails,
  } = useNoticeInbox({ config, offline, active, model, onOpen, onComparison });
  const disabled = !config?.live_available || offline;
  const unsettled = entries.some((entry) =>
    ['queued', 'reading'].includes(entry.state),
  );
  const selected = entries.filter((entry) =>
    ['selected', 'cancelled'].includes(entry.state),
  );
  const ready = entries.filter((entry) => entry.overview);
  const sources = entries.filter((entry) => !entry.sourceId);
  const posters = entries.filter((entry) => entry.sourceId);
  const hasReady = ready.length > 0;
  useEffect(() => {
    if (!hasReady) {
      announcedResults.current = false;
      return;
    }
    if (!active || announcedResults.current) return;
    announcedResults.current = true;
    const frame = requestAnimationFrame(() => {
      resultsHeading.current?.focus({ preventScroll: true });
      resultsHeading.current?.scrollIntoView?.({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [hasReady, active]);
  const priorityRanked = ready
    .map((entry, index) => {
      const feedback = feedbackEntries.find(
        (item) => item.key === entry.feedbackKey,
      )?.value;
      let decision = classifyOverview(
        entry.overview!.overview,
        profile,
        feedback,
      );
      if (entry.result) {
        const full = classifyNotice(entry.result.analysis, profile, feedback);
        if (full.personalized && full.rule !== 'profile-metadata-unavailable')
          decision = full;
        else if (
          Object.values(full.items).some((item) =>
            ['stated-obligation', 'stated-change'].includes(item.rule),
          )
        )
          decision = { ...full, level: 'important' };
      }
      return { entry, index, decision };
    })
    .sort(
      (a, b) =>
        weights[a.decision.level] - weights[b.decision.level] ||
        Number(!matchedRules.has(a.decision.rule)) -
          Number(!matchedRules.has(b.decision.rule)) ||
        Number(lowerRelevanceRules.has(a.decision.rule)) -
          Number(lowerRelevanceRules.has(b.decision.rule)) ||
        a.index - b.index,
    );
  const orderChanged =
    frozenOrder !== null &&
    priorityRanked.map((item) => item.entry.id).join(',') !==
      frozenOrder.join(',');
  const ranked = frozenOrder
    ? [...priorityRanked].sort((a, b) => {
        const position = (id: string) => {
          const index = frozenOrder.indexOf(id);
          return index < 0 ? frozenOrder.length : index;
        };
        return position(a.entry.id) - position(b.entry.id);
      })
    : priorityRanked;
  const freezeOrder = () =>
    setFrozenOrder(
      (previous) => previous ?? priorityRanked.map((item) => item.entry.id),
    );
  const filtered = ranked.filter(
    ({ entry, decision }) =>
      (filter === 'all' ||
        (filter === 'check'
          ? decision.needsCheck
          : decision.level === filter)) &&
      (topic === 'all' ||
        entry.overview!.overview.topics.some(
          (item) => item.category === topic,
        )),
  );
  const skipped = filtered.filter(
    (item) => item.decision.level === 'skippable',
  );
  const editingEntry = entries.find((entry) => entry.id === editing);
  const requestReplacement = (id: string, useCamera: boolean) => {
    setReplacing(id);
    if (useCamera) setCamera(true);
    else replacementInput.current?.click();
  };
  const retakeActions = (entry: (typeof entries)[number]) => (
    <div className="inbox-retake">
      <p className="inbox-check">New photo needed: {entry.retakeReason}</p>
      <p className="profile-help">
        {entry.sourceId
          ? 'Photograph just this poster, including all edges. Other results will stay.'
          : 'Replacing this source photo replaces all its poster results.'}
      </p>
      <div className="preview-actions">
        <button
          className="text-button"
          type="button"
          disabled={adding || Boolean(detailId)}
          onClick={() => requestReplacement(entry.id, true)}
        >
          Retake {entry.sourceId ? 'poster' : 'photo'}
        </button>
        <button
          className="text-button"
          type="button"
          disabled={adding || Boolean(detailId)}
          onClick={() => requestReplacement(entry.id, false)}
        >
          Upload replacement {entry.sourceId ? 'poster' : 'photo'}
        </button>
      </div>
    </div>
  );

  const card = ({ entry, decision }: (typeof ranked)[number]) => (
    <article
      className={`inbox-card inbox-${decision.level}`}
      key={entry.id}
      data-priority={decision.level}
      aria-label={entry.overview!.overview.title}
    >
      <img className="inbox-thumbnail" src={entry.thumbnailUrl} alt="" />
      <div className="inbox-card-body">
        <p className="profile-help">
          {entry.label} ·{' '}
          {sources.find((source) => source.id === entry.sourceId)?.file.name}
        </p>
        <div className="inbox-badges">
          <span className="inbox-badge">
            {decision.level === 'important' ? (
              <CircleAlert size={15} />
            ) : (
              <Info size={15} />
            )}
            {labels[decision.level]}
          </span>
          {(decision.needsCheck || entry.retakeReason) && (
            <span className="inbox-check">Needs checking</span>
          )}
        </div>
        <p className="profile-help">
          Eligibility:{' '}
          {entry.overview!.overview.audience
            ? 'check the stated conditions'
            : 'not established'}
        </p>
        {entry.overview!.overview.follow_up === 'optional_steps' && (
          <p className="profile-help">
            Next steps apply only if you choose to join.
          </p>
        )}
        {entry.overview!.overview.follow_up === 'existing_duty' && (
          <p className="inbox-check">
            Existing participants: check your duties.
          </p>
        )}
        <h3>
          <button
            className="inbox-title"
            type="button"
            disabled={Boolean(detailId) || (!entry.result && disabled)}
            onClick={() => void open(entry)}
          >
            {entry.overview!.overview.title}
          </button>
        </h3>
        {entry.retakeReason && retakeActions(entry)}
        {entry
          .overview!.inferences?.filter((item) => item.confidence > 0.95)
          .map((item, index) => (
            <p className="inbox-check" key={index}>
              Inferred reading: {item.text}{' '}
              <small>
                Estimated confidence {(item.confidence * 100).toFixed(1)}% ·{' '}
                {item.basis}
              </small>
            </p>
          ))}
        {Boolean(entry.overview!.inferences?.length) && (
          <p className="profile-help">
            Confidence is a model estimate, not a measured accuracy guarantee.
            Inferences do not determine priority.
          </p>
        )}
        {decision.level !== 'skippable' && (
          <p className="inbox-overview">
            {overviewPoints(entry.overview!.overview, decision.level).map(
              (point) => (
                <button
                  key={point.index}
                  type="button"
                  disabled={Boolean(detailId) || (!entry.result && disabled)}
                  title={`View ${sectionLabels[point.section].toLowerCase()}`}
                  onClick={() => void open(entry, point.section)}
                >
                  {point.text}
                  {/[.!?]$/.test(point.text) ? '' : '.'}
                </button>
              ),
            )}
          </p>
        )}
        {decision.level !== 'skippable' && (
          <button
            className="text-button"
            type="button"
            disabled={Boolean(detailId) || (!entry.result && disabled)}
            onClick={() => void open(entry)}
          >
            View details <ArrowRight size={16} />
          </button>
        )}
        <details className="inbox-reason">
          <summary>Why this level?</summary>
          <p>{decision.explanation}</p>
          {(entry.result
            ? entry.result.analysis.uncertainties.map((item) => item.reason)
            : entry.overview!.overview.uncertainties
          ).map((issue, index) => (
            <p className="inbox-check" key={index}>
              {issue}
            </p>
          ))}
          <p className="muted">
            {entry.result
              ? 'Full reading available in this session.'
              : 'Short first reading · Full instructions are generated when opened.'}
          </p>
          <button type="button" className="text-button" onClick={onEditProfile}>
            Edit priorities
          </button>
          <details>
            <summary>Source photo & quoted facts</summary>
            <img
              className="inbox-source"
              src={entry.url}
              alt="Original uploaded notice"
            />
            {entry.sourceId && (
              <details>
                <summary>Original board photo</summary>
                <img
                  className="inbox-source"
                  src={
                    sources.find((source) => source.id === entry.sourceId)?.url
                  }
                  alt="Source board photograph for this poster"
                />
              </details>
            )}
            {entry.overview!.overview.points.map((point, index) => (
              <blockquote key={index}>
                {point.text}
                <small lang={entry.overview!.overview.language ?? undefined}>
                  {point.source_quote}
                </small>
              </blockquote>
            ))}
          </details>
        </details>
        {detailId === entry.id && (
          <div className="processing-state" role="status">
            <LoaderCircle className="spin" size={20} />
            <span>Preparing full instructions…</span>
            <button
              type="button"
              className="text-button"
              onClick={cancelDetails}
            >
              Cancel
            </button>
          </div>
        )}
        {entry.error && (
          <p role="alert" className="inbox-check">
            {entry.error}
          </p>
        )}
      </div>
    </article>
  );
  return (
    <section
      className="notice-inbox"
      aria-label="Notice collection"
      hidden={!active}
    >
      <input
        ref={replacementInput}
        className="visually-hidden"
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        aria-label="Upload replacement photo"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file && replacing) void replace(replacing, file);
          event.target.value = '';
          setReplacing(null);
        }}
      />
      <input
        ref={input}
        className="visually-hidden"
        type="file"
        disabled={!config}
        multiple
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        aria-label="Upload notice image"
        onChange={(event) => {
          addFiles(Array.from(event.target.files ?? []));
          event.target.value = '';
        }}
      />
      <div
        className={`drop-zone ${dragging ? 'is-dragging' : ''} ${entries.length ? 'inbox-add-more' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <h2>
          {entries.length
            ? 'Add more notices'
            : 'Drop one or more notices here'}
        </h2>
        <p>
          Choose up to 3 photos. We separate the posters and give each one its
          own overview.
        </p>
        <div className="upload-actions">
          <button
            type="button"
            className="primary-button"
            disabled={!config}
            onClick={() => input.current?.click()}
          >
            <Upload size={18} />
            Upload Image
          </button>
          <button
            type="button"
            className="secondary-button"
            ref={cameraButton}
            disabled={!config}
            onClick={() => {
              setReplacing(null);
              setCamera(true);
            }}
          >
            <Camera size={18} />
            Take Photo
          </button>
        </div>
        <span className="file-format">
          JPG, PNG or WEBP · up to 3 photos · up to 12 posters per photo
          {config
            ? ` · ${Math.round(config.max_image_bytes / 1024 / 1024)} MB each`
            : ''}
        </span>
      </div>
      {error && (
        <div className="error-notice" role="alert">
          <p>{error}</p>
          <button
            className="icon-button"
            type="button"
            aria-label="Dismiss error"
            onClick={dismissError}
          >
            <X size={18} />
          </button>
        </div>
      )}
      {!config && <p role="status">Loading…</p>}
      {config && !config.live_available && (
        <p className="availability-note">
          Photo analysis is unavailable. You can still try an example.
        </p>
      )}
      {adding && <p role="status">Adding photos…</p>}
      {entries.length > 0 && (
        <>
          <details
            className="inbox-source-queue"
            open={
              unsettled ||
              selected.length > 0 ||
              entries.some((entry) => entry.retakeReason || entry.error)
            }
          >
            <summary>
              Selected images · {sources.length}{' '}
              {sources.length === 1 ? 'photo' : 'photos'} · {posters.length}{' '}
              {posters.length === 1 ? 'poster' : 'posters'}
            </summary>
            <div className="inbox-queue" aria-label="Selected images">
              {entries.map((entry) => (
                <div className="inbox-queued" key={entry.id}>
                  <img
                    src={entry.adjusted?.url ?? entry.thumbnailUrl}
                    alt={
                      !entry.sourceId && sources.length === 1
                        ? 'Preview of the selected notice'
                        : `Preview: ${entry.file.name}`
                    }
                  />
                  <div>
                    <strong>
                      {entry.result && !entry.overview
                        ? entry.result.analysis.document.title_english
                        : (entry.label ?? entry.file.name)}
                    </strong>
                    <span>{entryStatus(entry)}</span>
                    {entry.error && !entry.overview && !entry.retakeReason && (
                      <p role="alert">{entry.error}</p>
                    )}
                    <div className="preview-actions">
                      {['selected', 'cancelled', 'failed'].includes(
                        entry.state,
                      ) && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={Boolean(detailId)}
                          onClick={() => setEditing(entry.id)}
                        >
                          Adjust photo
                        </button>
                      )}
                      {entry.state === 'failed' && !entry.result && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={disabled}
                          onClick={() => retry(entry.id)}
                        >
                          {entry.sourceId
                            ? 'Retry overview'
                            : 'Retry poster detection'}
                        </button>
                      )}
                      {entry.state === 'failed' && entry.sourceId && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={
                            Boolean(detailId) || (!entry.result && disabled)
                          }
                          onClick={() => void open(entry)}
                        >
                          {entry.result
                            ? 'Open full instructions'
                            : 'Read full notice'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="text-button"
                        disabled={detailId === entry.id}
                        onClick={() => remove(entry)}
                        aria-label={`Remove ${entry.file.name}`}
                      >
                        Remove
                      </button>
                    </div>
                    {detailId === entry.id && !entry.overview && (
                      <div className="processing-state" role="status">
                        <LoaderCircle className="spin" size={20} />
                        <span>Preparing full instructions…</span>
                        <button
                          type="button"
                          className="text-button"
                          onClick={cancelDetails}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    {entry.adjusted && (
                      <p className="photo-tip">
                        Adjusted copy for analysis. Saving keeps the original
                        photo.
                      </p>
                    )}
                    {entry.file.size > MAX_UPLOAD_BYTES && (
                      <p className="photo-tip">
                        Large photos are compressed for analysis. This preview
                        shows the original.
                      </p>
                    )}
                  </div>
                  {entry.retakeReason &&
                    !entry.overview &&
                    retakeActions(entry)}
                </div>
              ))}
            </div>
          </details>
          <div className="inbox-toolbar">
            <p role="status">
              {ready.length} of {posters.length} overviews ready
              {entries.some((entry) => entry.state === 'retake')
                ? ` · ${entries.filter((entry) => entry.state === 'retake').length} need a new photo`
                : ''}
              {entries.some((entry) => entry.state === 'failed')
                ? ` · ${entries.filter((entry) => entry.state === 'failed').length} failed`
                : ''}
            </p>
            {selected.length > 0 && (
              <button
                className="primary-button"
                type="button"
                disabled={disabled || Boolean(detailId) || adding}
                onClick={start}
              >
                Read{' '}
                {selected.length === 1
                  ? 'notice'
                  : `${selected.length} notices`}
                <ArrowRight size={18} />
              </button>
            )}
            {unsettled && (
              <button type="button" className="text-button" onClick={stop}>
                Stop reading
              </button>
            )}
          </div>
        </>
      )}
      {ready.length > 0 && (
        <div className="inbox-results">
          <div className="inbox-heading">
            <h2 ref={resultsHeading} tabIndex={-1}>
              Your notices
            </h2>
            {orderChanged && (
              <button
                type="button"
                className="text-button"
                onClick={() => setFrozenOrder(null)}
              >
                Update priority order
              </button>
            )}
            <button
              className="text-button"
              type="button"
              onClick={onEditProfile}
            >
              Edit priorities
            </button>
          </div>
          <div className="inbox-filters">
            <label>
              Show
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="all">All notices</option>
                <option value="important">Important</option>
                <option value="potential">Potentially important</option>
                <option value="skippable">Can be skipped</option>
                <option value="check">Needs checking</option>
              </select>
            </label>
            <label>
              Topic
              <select
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
              >
                <option value="all">All topics</option>
                {[
                  ...new Set(
                    ready.flatMap((entry) =>
                      entry.overview!.overview.topics.map(
                        (item) => item.category,
                      ),
                    ),
                  ),
                ].map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {filtered.length === 0 && <p>No notices match these filters.</p>}
          <div
            className="inbox-list"
            onPointerDown={freezeOrder}
            onFocus={freezeOrder}
          >
            {filtered
              .filter((item) => item.decision.level !== 'skippable')
              .map(card)}
          </div>
          {skipped.length > 0 && (
            <details
              className="inbox-skipped"
              onPointerDown={freezeOrder}
              onFocus={freezeOrder}
              open={filter === 'skippable' ? true : undefined}
            >
              <summary>
                Can be skipped · {skipped.length}
                {skipped.some(
                  (item) => item.decision.needsCheck || item.entry.retakeReason,
                )
                  ? ' · Reading warnings available'
                  : ''}
              </summary>
              {skipped.map(card)}
            </details>
          )}
        </div>
      )}
      {config &&
        (config.debug_enabled || config.comparison_enabled) &&
        entries.length > 0 && (
          <details className="experiment-settings">
            <summary>Research controls</summary>
            {config.models.length > 0 && (
              <label>
                Analysis model
                <select
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                >
                  <option value="">Server default</option>
                  {config.models.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
            )}
            {config.comparison_enabled &&
              posters
                .filter((entry) => entry.overview)
                .map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className="text-button"
                    disabled={disabled || Boolean(detailId)}
                    onClick={() => void open(entry, undefined, 'comparison')}
                  >
                    Compare models: {entry.file.name}
                  </button>
                ))}
          </details>
        )}
      <p className="privacy-note">
        Photos are sent for reading. Save full instructions to keep a copy on
        this device.
      </p>
      {camera && (
        <CameraCapture
          onClose={() => {
            setCamera(false);
            setReplacing(null);
            cameraButton.current?.focus();
          }}
          onPhoto={(file) => {
            if (replacing) void replace(replacing, file);
            else addFiles([file]);
            setCamera(false);
            setReplacing(null);
            cameraButton.current?.focus();
          }}
          onUpload={() => {
            setCamera(false);
            if (replacing) replacementInput.current?.click();
            else input.current?.click();
          }}
        />
      )}
      {editingEntry && (
        <PhotoEditor
          file={editingEntry.file}
          url={editingEntry.url}
          onClose={() => setEditing(null)}
          onApply={(file) => {
            applyAdjustment(editingEntry.id, file);
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}
