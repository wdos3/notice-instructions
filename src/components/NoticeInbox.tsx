import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Camera,
  Expand,
  LoaderCircle,
  Upload,
  X,
} from 'lucide-react';
import type { ComparisonResult, PublicConfig } from '../../shared/schema';
import { classifyOverview } from '../../shared/overview';
import type { ProfileStore, UserProfile } from '../../shared/profile';
import { classifyNotice, type PriorityLevel } from '../../shared/priority';
import {
  useNoticeInbox,
  type InboxEntry,
  type OpenInboxNotice,
} from '../useNoticeInbox';
import { MAX_UPLOAD_BYTES } from '../imageUpload';
import { overviewTiming } from '../overviewDate';
import type { PosterStatus } from '../posterStatus';
import { CameraCapture } from './CameraCapture';
import { PhotoEditor } from './PhotoEditor';
import { NoticeOverviewCard } from './NoticeOverviewCard';
import { NoticePhotoPreview } from './NoticePhotoPreview';
import {
  NoticeBoardGallery,
  NoticeBoardLegend,
  NoticeBoardPhoto,
  PosterNumbers,
} from './NoticeBoardPhoto';
import { PosterOverviewDialog } from './PosterOverviewDialog';

const weights: Record<PriorityLevel, number> = {
  important: 0,
  potential: 1,
  skippable: 2,
};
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
  intro,
  config,
  offline,
  profile,
  feedbackEntries,
  active,
  onOpen,
  onComparison,
}: {
  intro?: ReactNode;
  config: PublicConfig | null;
  offline: boolean;
  profile: UserProfile;
  active: boolean;
  feedbackEntries: ProfileStore['feedback'];
  onOpen: (notice: OpenInboxNotice) => void;
  onComparison: (comparison: ComparisonResult, file: File) => void;
}) {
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
  const [camera, setCamera] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const replacementInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [model, setModel] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const cameraButton = useRef<HTMLButtonElement>(null);
  const inbox = useRef<HTMLElement>(null);
  const photoOverview = useRef<HTMLDetailsElement>(null);
  const previousPhotoCount = useRef(0);
  const [posterSelection, setPosterSelection] = useState<{
    id: string;
    trigger: HTMLButtonElement;
  } | null>(null);
  const {
    entries,
    posterGroups,
    checkingSimilar,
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
  const photoCount = sources.length;
  const findingPosters = sources.some(
    ({ state }) => state === 'queued' || state === 'reading',
  );
  useEffect(() => {
    if (!active) return;
    if (photoCount > previousPhotoCount.current) {
      if (photoOverview.current) photoOverview.current.open = true;
      if (inbox.current && inbox.current.getBoundingClientRect().top < 0)
        inbox.current.scrollIntoView?.({ block: 'start' });
    }
    previousPhotoCount.current = photoCount;
  }, [active, photoCount]);
  const readings = new Map(
    ready.map((entry) => {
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
      return [entry.id, { entry, decision, needsCheck, timing }] as const;
    }),
  );
  const grouped = posterGroups.flat();
  const groupsByFirstPoster = new Map(
    grouped.map((group) => [group.members[0].id, group] as const),
  );
  const repeatedIds = new Set(
    grouped.flatMap(({ members }) => members.slice(1).map(({ id }) => id)),
  );
  const boards = sources.map((source) => {
    const groups = posters
      .filter(
        (poster) =>
          poster.sourceId === source.id && !repeatedIds.has(poster.id),
      )
      .map((poster, index) => {
        const group = groupsByFirstPoster.get(poster.id);
        const copies = group?.members ?? [poster];
        const preferred = copies
          .flatMap(({ id }) => readings.get(id) ?? [])
          .sort(
            (a, b) =>
              weights[a.decision.level] - weights[b.decision.level] ||
              Number(Boolean(a.entry.retakeReason)) -
                Number(Boolean(b.entry.retakeReason)) ||
              Number(a.needsCheck) - Number(b.needsCheck) ||
              b.entry.overview!.overview.points.length -
                a.entry.overview!.overview.points.length,
          );
        const best =
          preferred.find(
            (reading) => reading.timing.hasEndDate && !reading.timing.expired,
          ) ??
          preferred.find((reading) => reading.timing.expired) ??
          preferred[0];
        const entry = best?.entry ?? poster;
        const priority = preferred[0]?.decision.level;
        const status: PosterStatus | undefined =
          priority && priority !== 'skippable' && best?.timing.expired
            ? 'expired'
            : priority;
        return {
          id: poster.id,
          number: index + 1,
          title:
            entry.overview?.overview.title ?? entry.label ?? entry.file.name,
          status,
          entry,
          reading: best,
          copies,
          readingsDiffer: group?.readingsDiffer ?? false,
        };
      });
    return { source, groups };
  });
  const selectedPoster = posterSelection?.id;
  const selectedBoard = boards.find(({ groups }) =>
    groups.some(({ copies }) => copies.some(({ id }) => id === selectedPoster)),
  );
  const selectedGroup = selectedBoard?.groups.find(({ copies }) =>
    copies.some(({ id }) => id === selectedPoster),
  );
  const openPoster = (id: string, trigger: HTMLButtonElement) => {
    setPosterSelection({ id, trigger });
  };
  const closePoster = () => {
    cancelDetails();
    setPosterSelection(null);
  };
  const editingEntry = entries.find((entry) => entry.id === editing);
  const previewEntry = entries.find((entry) => entry.id === previewing);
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
          onClick={() => {
            setReplacing(entry.id);
            setCamera(true);
          }}
        >
          Retake {entry.sourceId ? 'poster' : 'photo'}
        </button>
        <button
          className="text-button"
          type="button"
          disabled={adding || Boolean(detailId)}
          onClick={() => {
            setReplacing(entry.id);
            replacementInput.current?.click();
          }}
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
          onClick={() => {
            remove(entry);
            if (entry.id === selectedPoster) closePoster();
          }}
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

  return (
    <section
      ref={inbox}
      className="notice-inbox"
      data-has-photos={photoCount > 0 ? true : undefined}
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
      <div className="inbox-intake">
        {photoCount === 0 ? (
          intro
        ) : (
          <div className="inbox-toolbar">
            <p role="status">
              {posters.length > 0
                ? `${ready.length} of ${posters.length} overviews ready`
                : findingPosters
                  ? 'Finding posters…'
                  : `${photoCount} ${photoCount === 1 ? 'photo' : 'photos'} added`}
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
                className="primary-button inbox-read"
                type="button"
                disabled={disabled || Boolean(detailId) || adding}
                onClick={start}
              >
                Read{' '}
                {selected.length === 1
                  ? 'notice'
                  : `${selected.length} notices`}
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            )}
            {checkingSimilar && (
              <span role="status">Checking similar posters…</span>
            )}
            {(unsettled || checkingSimilar) && (
              <button type="button" className="text-button" onClick={stop}>
                Stop reading
              </button>
            )}
          </div>
        )}
        <div
          className={`drop-zone ${dragging ? 'is-dragging' : ''} ${photoCount ? 'inbox-add-more' : ''}`}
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
          {photoCount === 0 && (
            <>
              <h2>Drop one or more notices here</h2>
              <p>
                Choose up to 3 photos. We separate the posters and give each one
                its own overview.
              </p>
            </>
          )}
          <div className="upload-actions">
            <button
              type="button"
              className={photoCount ? 'secondary-button' : 'primary-button'}
              disabled={!config}
              onClick={() => input.current?.click()}
            >
              <Upload size={18} aria-hidden="true" />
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
              <Camera size={18} aria-hidden="true" />
              Take Photo
            </button>
          </div>
          {photoCount === 0 && (
            <span className="file-format">
              JPG, PNG or WEBP · up to 3 photos · up to 12 posters per photo
              {config
                ? ` · ${Math.round(config.max_image_bytes / 1024 / 1024)} MB each`
                : ''}
            </span>
          )}
        </div>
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
      {photoCount > 0 && (
        <details className="inbox-board-overview" ref={photoOverview} open>
          <summary>Photo overview</summary>
          <section className="inbox-board-content" aria-label="Photo overview">
            {posters.length > 0 && (
              <>
                <p>Tap a poster or its number to open its overview.</p>
                <NoticeBoardLegend
                  showUnclassified={boards.some(({ groups }) =>
                    groups.some(({ status }) => !status),
                  )}
                />
              </>
            )}
            <NoticeBoardGallery>
              {boards.map(({ source, groups }) => (
                <Fragment key={source.id}>
                  <NoticeBoardPhoto
                    url={source.adjusted?.url ?? source.url}
                    alt={
                      sources.length === 1
                        ? 'Preview of the selected notice'
                        : `Board photo: ${source.file.name}`
                    }
                    posters={groups.flatMap((group) =>
                      group.copies.flatMap(({ id, bounds, outline }) =>
                        bounds ? [{ ...group, id, bounds, outline }] : [],
                      ),
                    )}
                    onSelect={openPoster}
                  />
                  <PosterNumbers posters={groups} onSelect={openPoster} />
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
      )}
      {active && posterSelection && selectedBoard && selectedGroup && (
        <PosterOverviewDialog
          number={selectedGroup.number}
          title={selectedGroup.title}
          posters={selectedBoard.groups}
          trigger={posterSelection.trigger}
          onSelect={(id) => {
            if (id !== selectedGroup.id) {
              cancelDetails();
              setPosterSelection({ ...posterSelection, id });
            }
          }}
          onClose={closePoster}
        >
          {selectedGroup.reading && selectedGroup.status ? (
            <NoticeOverviewCard
              key={selectedGroup.id}
              entry={selectedGroup.entry}
              status={selectedGroup.status}
              needsCheck={
                selectedGroup.readingsDiffer || selectedGroup.reading.needsCheck
              }
              source={selectedBoard.source}
              disabled={
                Boolean(detailId) || (!selectedGroup.entry.result && disabled)
              }
              loading={selectedGroup.copies.some(({ id }) => id === detailId)}
              timing={selectedGroup.reading.timing}
              onOpen={(target, source = selectedGroup.entry) =>
                void open(source, target)
              }
              onPreview={() => setPreviewing(selectedGroup.entry.id)}
              onCancel={cancelDetails}
              onRemove={() => {
                remove(selectedGroup.entry);
                closePoster();
              }}
              retakeControls={
                selectedGroup.entry.retakeReason
                  ? retakeActions(selectedGroup.entry)
                  : null
              }
              relatedEntries={selectedGroup.copies.filter(
                ({ id }) => id !== selectedGroup.entry.id,
              )}
              readingsDiffer={selectedGroup.readingsDiffer}
            />
          ) : (
            <div className="inbox-poster-status">
              <h3>{selectedGroup.title}</h3>
              <button
                type="button"
                className="text-button inbox-board-enlarge"
                aria-label={`Enlarge photo: ${selectedGroup.title}`}
                aria-haspopup="dialog"
                onClick={() => setPreviewing(selectedGroup.entry.id)}
              >
                <Expand size={16} aria-hidden="true" /> Enlarge poster
              </button>
              <p role="status">{entryStatus(selectedGroup.entry)}</p>
              {entryActions(selectedGroup.entry)}
              {selectedGroup.entry.retakeReason &&
                retakeActions(selectedGroup.entry)}
            </div>
          )}
        </PosterOverviewDialog>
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
            if (!replacing) cameraButton.current?.focus();
          }}
          onPhoto={(file) => {
            if (replacing) void replace(replacing, file);
            else addFiles([file]);
            setCamera(false);
            setReplacing(null);
            if (!replacing) cameraButton.current?.focus();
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
