import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ArrowRight,
  Camera,
  Expand,
  LoaderCircle,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import type { ComparisonResult, PublicConfig } from '../../shared/schema';
import { classifyOverview } from '../../shared/overview';
import { groupSimilarNotices } from '../../shared/noticeGroups';
import { nearIdenticalPhotos, samePosterRegion } from '../duplicatePhotos';
import type { ProfileStore, UserProfile } from '../../shared/profile';
import { classifyNotice, type PriorityLevel } from '../../shared/priority';
import {
  useNoticeInbox,
  type InboxEntry,
  type OpenInboxNotice,
} from '../useNoticeInbox';
import { MAX_UPLOAD_BYTES } from '../imageUpload';
import { overviewTiming } from '../overviewDate';
import { CameraCapture } from './CameraCapture';
import { PhotoEditor } from './PhotoEditor';
import { NoticeOverviewCard } from './NoticeOverviewCard';
import { NoticePhotoPreview } from './NoticePhotoPreview';
import { NoticeBundle } from './NoticeBundle';
import {
  NoticeBoardGallery,
  NoticeBoardLegend,
  NoticeBoardPhoto,
} from './NoticeBoardPhoto';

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

function entryStatus(entry: InboxEntry) {
  if (entry.result && !entry.overview) return 'Full reading ready';
  if (entry.state === 'reading') {
    if (entry.serverBusy) return 'Server busy. Retrying…';
    return entry.sourceId ? 'Reading overview…' : 'Finding posters…';
  }
  if (entry.state === 'failed' && entry.serverBusy) return 'Server busy';
  const labels: Record<InboxEntry['state'], string> = {
    selected: 'Image ready',
    queued: 'Waiting',
    reading: '',
    ready: 'Overview ready',
    detected: 'Posters found',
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
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [active]);
  const [topic, setTopic] = useState('all');
  const [frozenOrder, setFrozenOrder] = useState<string[] | null>(null);
  const [camera, setCamera] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const replacementInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [model, setModel] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const cameraButton = useRef<HTMLButtonElement>(null);
  const [overviewJump, setOverviewJump] = useState<{ id: string } | null>(null);
  const completeOverviewJump = useCallback((request: { id: string }) => {
    setOverviewJump((current) => (current === request ? null : current));
  }, []);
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
  const recoveryPosters = posters.filter(
    (entry) =>
      !entry.overview &&
      ['selected', 'cancelled', 'failed', 'retake'].includes(entry.state),
  );
  const readings = ready.map((entry, index) => {
    const reading = entry.overview!;
    const feedback = feedbackEntries.find(
      (item) => item.key === entry.feedbackKey,
    )?.value;
    let decision = classifyOverview(reading.overview, profile, feedback);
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
    const needsCheck =
      decision.needsCheck ||
      Boolean(entry.retakeReason) ||
      reading.overview.uncertainties.length > 0 ||
      Boolean(reading.inferences?.some((item) => !item.date_year)) ||
      Boolean(entry.result?.analysis.uncertainties.length);
    const timing = overviewTiming(reading, entry.uploadedOn, now);
    return { entry, index, decision, needsCheck, timing };
  });
  const matchingSources = new Map<string, Set<string>>();
  for (const [index, source] of sources.entries()) {
    if (!source.photoSignature || source.adjusted) continue;
    const matches = new Set<string>();
    for (const other of sources.slice(index + 1)) {
      if (
        other.photoSignature &&
        !other.adjusted &&
        nearIdenticalPhotos(source.photoSignature, other.photoSignature)
      ) {
        matches.add(other.id);
      }
    }
    if (matches.size) matchingSources.set(source.id, matches);
  }
  const sameCapture = (a: InboxEntry, b: InboxEntry) =>
    !!a.sourceId &&
    !!b.sourceId &&
    !!a.bounds &&
    !!b.bounds &&
    // Replacement photos keep the original slot for navigation but have their own pixels.
    !a.hash &&
    !b.hash &&
    !a.adjusted &&
    !b.adjusted &&
    (matchingSources.get(a.sourceId)?.has(b.sourceId) === true ||
      matchingSources.get(b.sourceId)?.has(a.sourceId) === true) &&
    samePosterRegion(a.bounds, b.bounds);
  const groups = groupSimilarNotices(
    readings,
    (item) => item.entry.overview!.overview,
    {
      sameCapture: (a, b) => sameCapture(a.entry, b.entry),
      ocrText: (item) => item.entry.ocrText,
    },
  ).map(({ members, readingsDiffer }) => {
    const preferred = [...members].sort(
      (a, b) =>
        weights[a.decision.level] - weights[b.decision.level] ||
        Number(Boolean(a.entry.retakeReason)) -
          Number(Boolean(b.entry.retakeReason)) ||
        Number(a.needsCheck) - Number(b.needsCheck) ||
        b.entry.overview!.overview.points.length -
          a.entry.overview!.overview.points.length,
    );
    const level = preferred[0].decision.level;
    const representative =
      preferred.find(
        (item) => item.timing.hasEndDate && !item.timing.expired,
      ) ??
      preferred.find((item) => item.timing.expired) ??
      preferred[0];
    const expired = representative.timing.expired;
    return {
      representative: {
        ...representative,
        expired,
        decision: { ...representative.decision, level },
      },
      readingsDiffer,
      members: members.map((item) => ({
        ...item,
        expired,
        decision: { ...item.decision, level },
      })),
    };
  });
  const groupsById = new Map(
    groups.flatMap((group) =>
      group.members.map(({ entry }) => [entry.id, group] as const),
    ),
  );
  const compareTiers = (
    a: (typeof groups)[number]['representative'],
    b: (typeof groups)[number]['representative'],
  ) =>
    Number(a.expired) - Number(b.expired) ||
    weights[a.decision.level] - weights[b.decision.level];
  const priorityRanked = groups
    .flatMap((group) => group.members)
    .sort(
      (a, b) =>
        compareTiers(a, b) ||
        Number(!matchedRules.has(a.decision.rule)) -
          Number(!matchedRules.has(b.decision.rule)) ||
        Number(lowerRelevanceRules.has(a.decision.rule)) -
          Number(lowerRelevanceRules.has(b.decision.rule)) ||
        a.index - b.index,
    );
  const frozenPositions = new Map(frozenOrder?.map((id, index) => [id, index]));
  const ranked = frozenOrder
    ? [...priorityRanked].sort(
        (a, b) =>
          compareTiers(a, b) ||
          (frozenPositions.get(a.entry.id) ?? frozenOrder.length) -
            (frozenPositions.get(b.entry.id) ?? frozenOrder.length),
      )
    : priorityRanked;
  const orderChanged = ranked.some(
    (item, index) => item.entry.id !== priorityRanked[index].entry.id,
  );
  const freezeOrder = () =>
    setFrozenOrder(
      (previous) => previous ?? priorityRanked.map((item) => item.entry.id),
    );
  const filtered = ranked.filter(
    ({ entry, decision, needsCheck }) =>
      (filter === 'all' ||
        (filter === 'check' ? needsCheck : decision.level === filter)) &&
      (topic === 'all' ||
        entry.overview!.overview.topics.some(
          (item) => item.category === topic,
        )),
  );
  const skipped = filtered.filter(
    (item) => item.decision.level === 'skippable',
  );
  const jumpToOverview = (id: string) => {
    const group = groupsById.get(id);
    if (!filtered.some((item) => groupsById.get(item.entry.id) === group)) {
      setFilter('all');
      setTopic('all');
    }
    setOverviewJump({ id });
  };
  const editingEntry = entries.find((entry) => entry.id === editing);
  const previewEntry = entries.find((entry) => entry.id === previewing);
  const requestReplacement = (id: string, useCamera: boolean) => {
    setReplacing(id);
    if (useCamera) setCamera(true);
    else replacementInput.current?.click();
  };
  const retakeActions = (entry: (typeof entries)[number]) => (
    <div className="inbox-retake">
      <p className="inbox-check">
        {entry.overview ? 'A clearer photo may help: ' : 'New photo needed: '}
        {entry.retakeReason}
      </p>
      <p className="profile-help">
        {entry.overview && 'You can still use the readable information. '}
        {entry.sourceId
          ? 'Replace just this poster to keep your other results.'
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
  const entryActions = (entry: InboxEntry) => (
    <>
      {entry.error && !entry.retakeReason && <p role="alert">{entry.error}</p>}
      <div className="preview-actions">
        {['selected', 'cancelled', 'failed'].includes(entry.state) && (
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
            {entry.sourceId ? 'Retry overview' : 'Retry poster detection'}
          </button>
        )}
        {entry.state === 'failed' && entry.sourceId && (
          <button
            type="button"
            className="text-button"
            disabled={Boolean(detailId) || (!entry.result && disabled)}
            onClick={() => void open(entry)}
          >
            {entry.result ? 'Open full instructions' : 'Read full notice'}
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
      {detailId === entry.id && (
        <div className="processing-state" role="status">
          <LoaderCircle className="spin" size={20} aria-hidden="true" />
          <span>Preparing full instructions…</span>
          <button type="button" className="text-button" onClick={cancelDetails}>
            Cancel
          </button>
        </div>
      )}
      {entry.adjusted && (
        <p className="photo-tip">
          Showing the adjusted photo used for analysis.
        </p>
      )}
      {entry.file.size > MAX_UPLOAD_BYTES && (
        <p className="photo-tip">
          Large photos are compressed for analysis.
          {!entry.adjusted && ' This preview shows the original.'}
        </p>
      )}
    </>
  );

  const card = (
    { entry, decision, needsCheck, timing }: (typeof ranked)[number],
    relatedNotices?: ReactNode,
    key = entry.id,
    relatedEntries?: readonly InboxEntry[],
  ) => (
    <NoticeOverviewCard
      key={key}
      entry={entry}
      decision={decision}
      needsCheck={needsCheck}
      source={sources.find((source) => source.id === entry.sourceId)}
      disabled={Boolean(detailId) || (!entry.result && disabled)}
      loading={detailId === entry.id}
      timing={timing}
      onOpen={(target, source = entry) => {
        if (source.id !== entry.id) jumpToOverview(source.id);
        void open(source, target);
      }}
      onPreview={() => setPreviewing(entry.id)}
      onCancel={cancelDetails}
      onRemove={() => remove(entry)}
      onFocusHandled={completeOverviewJump}
      focusRequest={
        !relatedNotices && overviewJump?.id === entry.id
          ? overviewJump
          : undefined
      }
      retakeControls={entry.retakeReason ? retakeActions(entry) : null}
      relatedNotices={relatedNotices}
      relatedEntries={relatedEntries}
    />
  );
  const groupedCards = (items: typeof ranked) =>
    [...new Set(items.map(({ entry }) => groupsById.get(entry.id)!))].map(
      (group) => {
        if (group.members.length === 1) return card(group.members[0]);
        const retakes = group.members.filter(
          (member) => member.entry.retakeReason,
        ).length;
        return card(
          {
            ...group.representative,
            needsCheck: group.members.some((member) => member.needsCheck),
          },
          <NoticeBundle
            count={group.members.length}
            retakes={retakes}
            readingsDiffer={group.readingsDiffer}
            openRequest={
              group.members.some(({ entry }) => entry.id === overviewJump?.id)
                ? (overviewJump ?? undefined)
                : undefined
            }
          >
            {group.members.map((member) => card(member))}
          </NoticeBundle>,
          group.members[0].entry.id,
          group.members
            .map((member) => member.entry)
            .filter((entry) => entry.id !== group.representative.entry.id),
        );
      },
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
          <div className="inbox-toolbar">
            <p role="status">
              {ready.length} of {posters.length} overviews ready
              {entries.some(
                (entry) => entry.state === 'reading' && entry.serverBusy,
              )
                ? ' · Waiting for the server to free up'
                : ''}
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
          <details className="inbox-board-overview" open>
            <summary>Photo overview</summary>
            <section
              className="inbox-board-content"
              aria-label="Photo overview"
            >
              {ready.some((entry) => entry.bounds) && (
                <>
                  <p>Select a poster to jump to its overview.</p>
                  <NoticeBoardLegend />
                </>
              )}
              <NoticeBoardGallery>
                {sources.map((source) => (
                  <Fragment key={source.id}>
                    <NoticeBoardPhoto
                      url={source.adjusted?.url ?? source.url}
                      alt={
                        sources.length === 1
                          ? 'Preview of the selected notice'
                          : `Board photo: ${source.file.name}`
                      }
                      posters={ranked.flatMap(({ entry, decision }) =>
                        entry.sourceId === source.id && entry.bounds
                          ? [
                              {
                                id: entry.id,
                                title: entry.overview!.overview.title,
                                bounds: entry.bounds,
                                priority: decision.level,
                              },
                            ]
                          : [],
                      )}
                      onSelect={jumpToOverview}
                    />
                    <div className="inbox-board-caption">
                      <strong>{source.file.name}</strong>
                      <button
                        type="button"
                        className="text-button inbox-board-enlarge"
                        aria-label={`Enlarge photo: ${source.file.name}`}
                        aria-haspopup="dialog"
                        onClick={() => setPreviewing(source.id)}
                      >
                        <Expand size={16} aria-hidden="true" /> Enlarge photo
                      </button>
                      {source.state !== 'detected' && (
                        <span>{entryStatus(source)}</span>
                      )}
                      {entryActions(source)}
                      {source.retakeReason && retakeActions(source)}
                    </div>
                  </Fragment>
                ))}
              </NoticeBoardGallery>
            </section>
          </details>
          {recoveryPosters.length > 0 && (
            <section
              className="inbox-poster-recovery"
              aria-label="Posters needing attention"
            >
              <h2>Posters needing attention</h2>
              <div className="inbox-queue">
                {recoveryPosters.map((entry) => (
                  <div className="inbox-queued" key={entry.id}>
                    <button
                      type="button"
                      className="notice-photo-button inbox-thumbnail"
                      aria-label={`Enlarge photo: ${entry.label ?? entry.file.name}`}
                      aria-haspopup="dialog"
                      onClick={() => setPreviewing(entry.id)}
                    >
                      <img
                        src={entry.adjusted?.url ?? entry.thumbnailUrl}
                        alt=""
                      />
                      <Expand size={14} aria-hidden="true" />
                    </button>
                    <div>
                      <strong>
                        {entry.result?.analysis.document.title_english ??
                          entry.label ??
                          entry.file.name}
                      </strong>
                      <span>{entryStatus(entry)}</span>
                      {entryActions(entry)}
                    </div>
                    {entry.retakeReason && retakeActions(entry)}
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {ready.length > 0 && (
        <div className="inbox-results">
          <div className="inbox-heading">
            <h2>Your notices</h2>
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
          <details className="inbox-filter-panel">
            <summary>
              <span>
                {orderChanged
                  ? 'Priority order held'
                  : 'Eligible notices first'}
              </span>
              <span className="inbox-filter-label">
                <SlidersHorizontal size={16} aria-hidden="true" />
                Filters
                {filter !== 'all' || topic !== 'all'
                  ? ` (${Number(filter !== 'all') + Number(topic !== 'all')})`
                  : ''}
              </span>
            </summary>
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
          </details>
          {filtered.length === 0 && <p>No notices match these filters.</p>}
          <div
            className="inbox-list"
            onPointerDown={freezeOrder}
            onFocus={freezeOrder}
          >
            {groupedCards(
              filtered.filter((item) => item.decision.level !== 'skippable'),
            )}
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
                {skipped.some((item) => item.needsCheck)
                  ? ' · Reading warnings available'
                  : ''}
              </summary>
              {groupedCards(skipped)}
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
      {active && previewEntry && (
        <NoticePhotoPreview
          key={previewEntry.id}
          title={
            previewEntry.overview?.overview.title ??
            previewEntry.label ??
            previewEntry.file.name
          }
          url={previewEntry.adjusted?.url ?? previewEntry.url}
          originalUrl={
            previewEntry.sourceId
              ? sources.find((source) => source.id === previewEntry.sourceId)
                  ?.url
              : previewEntry.adjusted
                ? previewEntry.url
                : undefined
          }
          retakeReason={previewEntry.retakeReason}
          onClose={() => setPreviewing(null)}
        />
      )}
    </section>
  );
}
