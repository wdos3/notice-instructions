import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnalysisResult,
  ComparisonResult,
  PublicConfig,
} from '../shared/schema';
import type { OverviewResult, OverviewSection } from '../shared/overview';
import {
  analyzeImage,
  compareImage,
  detectPosters,
  readOverview,
  RequestError,
} from './api';
import {
  createImagePreview,
  cropPoster,
  prepareOverviewUpload,
} from './imageUpload';
import type { createPosterOcr } from './posterOcr';
import {
  MAX_PHOTOS,
  sortPostersByPosition,
  type PosterBounds,
  type PosterOutline,
} from '../shared/posters';
import { seoulCalendarDate } from '../shared/seoulDate';
import { noticeFeedbackKey } from './profile';
import { candidatePosterFiles, groupInboxPosters } from './posterGrouping';

const MAX_BATCH_BYTES = 75 * 1024 * 1024;
export type InboxEntry = {
  id: string;
  file: File;
  uploadedOn: string;
  url: string;
  hash: string;
  thumbnailUrl: string;
  adjusted?: { file: File; url: string };
  sourceId?: string;
  label?: string;
  bounds?: PosterBounds;
  outline?: PosterOutline;
  retakeReason?: string;
  state:
    | 'selected'
    | 'queued'
    | 'reading'
    | 'ready'
    | 'failed'
    | 'cancelled'
    | 'detected'
    | 'retake';
  overview?: OverviewResult;
  ocrText?: string;
  paddleOcrText?: string;
  result?: AnalysisResult;
  error?: string;
  serverBusy?: boolean;
  feedbackKey?: string;
};
function releaseEntry(entry: InboxEntry) {
  URL.revokeObjectURL(entry.url);
  URL.revokeObjectURL(entry.thumbnailUrl);
  if (entry.adjusted) URL.revokeObjectURL(entry.adjusted.url);
}

async function prepareSource(original: File, maxBytes: number) {
  const supportedName = /\.(jpe?g|png|webp)$/i.test(original.name);
  if (
    (!['image/jpeg', 'image/png', 'image/webp'].includes(original.type) &&
      (original.type || !supportedName)) ||
    /\.(heic|heif)$/i.test(original.name)
  )
    throw new Error(
      'Choose a JPG, JPEG, PNG, or WEBP image. HEIC photos must be exported as JPG.',
    );
  if (!original.size || original.size > maxBytes)
    throw new Error(
      `Choose a nonempty image up to ${Math.round(maxBytes / 1024 / 1024)} MB.`,
    );
  const file = original.type
    ? original
    : new File([original], original.name, {
        type: /\.png$/i.test(original.name)
          ? 'image/png'
          : /\.webp$/i.test(original.name)
            ? 'image/webp'
            : 'image/jpeg',
        lastModified: original.lastModified,
      });
  const digest = await crypto.subtle.digest(
    'SHA-256',
    await file.arrayBuffer(),
  );
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const thumbnail = await createImagePreview(file);
  return { file, hash, thumbnail };
}
export type OpenInboxNotice = {
  id: string;
  file: File;
  result: AnalysisResult;
  target?: OverviewSection;
  posterCopies: readonly InboxEntry[];
};
const message = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'This notice could not be read. Please try again.';
export function useNoticeInbox({
  config,
  offline,
  active,
  model,
  onOpen,
  onComparison,
}: {
  config: PublicConfig | null;
  offline: boolean;
  active: boolean;
  model: string;
  onOpen: (notice: OpenInboxNotice) => void;
  onComparison: (comparison: ComparisonResult, file: File) => void;
}) {
  const [entries, setEntries] = useState<InboxEntry[]>([]);
  const current = useRef(entries);
  const [adding, setAdding] = useState(false);
  const addCount = useRef(0);
  const [running, setRunning] = useState(false);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const mounted = useRef(true);
  const addChain = useRef<Promise<void>>(Promise.resolve());
  const jobs = useRef(
    new Map<string, { controller: AbortController; promise: Promise<void> }>(),
  );
  const detail = useRef<AbortController | null>(null);
  const ocr = useRef<ReturnType<typeof createPosterOcr> | undefined>(undefined);
  const paddleAttempts = useRef(new WeakSet<File>());
  const [checkingSimilar, setCheckingSimilar] = useState(false);
  const posterGroups = useMemo(() => groupInboxPosters(entries), [entries]);
  const listScroll = useRef(0);
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  const update = useCallback(
    (change: (items: InboxEntry[]) => InboxEntry[]) => {
      current.current = change(current.current);
      if (mounted.current) setEntries(current.current);
    },
    [],
  );
  const patch = useCallback(
    (id: string, values: Partial<InboxEntry>) =>
      update((items) =>
        items.map((item) => (item.id === id ? { ...item, ...values } : item)),
      ),
    [update],
  );
  useEffect(() => {
    mounted.current = true;
    const activeJobs = jobs.current;
    return () => {
      mounted.current = false;
      for (const job of activeJobs.values()) job.controller.abort();
      detail.current?.abort();
      ocr.current?.dispose();
      ocr.current = undefined;
      for (const entry of current.current) releaseEntry(entry);
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() =>
      window.scrollTo?.({ top: listScroll.current }),
    );
    const remember = () => {
      listScroll.current = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', remember);
    };
  }, [active]);
  useEffect(() => {
    if (!active || !running || offline || detailId) return;
    for (const entry of current.current.filter(
      (item) => item.state === 'queued',
    )) {
      if (jobs.current.size >= (config?.overview_concurrency ?? 2)) break;
      if (jobs.current.has(entry.id)) continue;
      const controller = new AbortController();
      const onBusy = () => {
        if (!controller.signal.aborted && mounted.current)
          patch(entry.id, { serverBusy: true });
      };
      const promise = (async () => {
        if (entry.sourceId) {
          const file = await prepareOverviewUpload(
            entry.adjusted?.file ?? entry.file,
            controller.signal,
          );
          const readText = async () => {
            if (
              typeof Worker === 'undefined' ||
              typeof WebAssembly === 'undefined' ||
              !current.current.some(
                (other) =>
                  other.sourceId === entry.sourceId && other.id !== entry.id,
              )
            )
              return undefined;
            try {
              const { createPosterOcr } = await import('./posterOcr');
              if (!mounted.current || controller.signal.aborted)
                return undefined;
              ocr.current ??= createPosterOcr();
              return await ocr.current.read(file, controller.signal);
            } catch (cause) {
              console.warn('Local poster OCR could not load.', cause);
              return undefined;
            }
          };
          const [result, ocrText] = await Promise.all([
            readOverview(file, controller.signal, onBusy),
            readText(),
          ]);
          if (!controller.signal.aborted && mounted.current)
            patch(entry.id, {
              overview: result,
              ocrText,
              state: 'ready',
              serverBusy: false,
              // A closer reading supersedes detection; older responses may omit this decision.
              retakeReason:
                result.retake_reason === undefined
                  ? entry.retakeReason
                  : (result.retake_reason ?? undefined),
              error: undefined,
            });
          return;
        }
        const result = await detectPosters(
          entry.adjusted?.file ?? entry.file,
          controller.signal,
          onBusy,
        );
        const children: InboxEntry[] = [];
        try {
          for (const [index, poster] of sortPostersByPosition(
            result.scene.posters,
          ).entries()) {
            const file = await cropPoster(
              entry.adjusted?.file ?? entry.file,
              poster.bounds,
              index,
              controller.signal,
            );
            const thumbnail = await createImagePreview(file);
            controller.signal.throwIfAborted();
            // Preserve the established Save-original behavior for one manually
            // adjusted notice. Multi-poster crops are their own source images.
            const adjusted =
              file === entry.adjusted?.file && result.scene.posters.length === 1
                ? { file, url: URL.createObjectURL(file) }
                : undefined;
            const original = adjusted ? entry.file : file;
            children.push({
              id: crypto.randomUUID(),
              file: original,
              uploadedOn: entry.uploadedOn,
              adjusted,
              hash: '',
              url: URL.createObjectURL(original),
              thumbnailUrl: URL.createObjectURL(thumbnail),
              sourceId: entry.id,
              label: poster.label,
              bounds: poster.bounds,
              outline: poster.outline,
              state: 'queued',
              retakeReason: poster.retake_reason ?? undefined,
            });
          }
          controller.signal.throwIfAborted();
          if (!mounted.current) return;
          update((items) => [
            ...items.map((item) =>
              item.id === entry.id
                ? {
                    ...item,
                    state: 'detected' as const,
                    serverBusy: false,
                    retakeReason: result.scene.photo_retake_reason ?? undefined,
                    error: result.scene.more_posters
                      ? 'More than 12 posters were found. Add closer photos of the remaining posters after removing a source photo.'
                      : undefined,
                  }
                : item,
            ),
            ...children,
          ]);
        } finally {
          // Aborted/failed preparations never leave orphaned image URLs.
          if (
            controller.signal.aborted ||
            !mounted.current ||
            !current.current.some((item) => item.id === children[0]?.id)
          )
            children.forEach(releaseEntry);
        }
      })()
        .catch((cause) => {
          const serverBusy =
            cause instanceof RequestError && cause.code === 'SERVER_BUSY';
          if (
            !controller.signal.aborted &&
            mounted.current &&
            cause instanceof RequestError &&
            cause.code === 'RATE_LIMIT'
          ) {
            setRunning(false);
            setError(
              'Reading paused at the request limit. Your results are kept. Wait a minute, then retry the failed poster or read the remaining notices.',
            );
            update((items) =>
              items.map((item) =>
                item.state === 'queued' ? { ...item, state: 'selected' } : item,
              ),
            );
          }
          if (!controller.signal.aborted && mounted.current)
            patch(entry.id, {
              state:
                cause instanceof RequestError &&
                cause.code === 'UNREADABLE_DOCUMENT'
                  ? 'retake'
                  : 'failed',
              error: serverBusy
                ? 'The server is still busy. Your photo is ready to retry.'
                : message(cause),
              serverBusy,
              retakeReason:
                cause instanceof RequestError &&
                cause.code === 'UNREADABLE_DOCUMENT'
                  ? message(cause)
                  : undefined,
            });
        })
        .finally(() => {
          jobs.current.delete(entry.id);
          if (mounted.current) setTick((value) => value + 1);
        });
      jobs.current.set(entry.id, { controller, promise });
      patch(entry.id, {
        state: 'reading',
        error: undefined,
        serverBusy: false,
      });
    }
    // Tasks are keyed by ID; re-renders never start a second request for a reading entry.
  }, [
    entries,
    running,
    tick,
    active,
    offline,
    detailId,
    patch,
    update,
    config?.overview_concurrency,
  ]);

  useEffect(() => {
    if (
      !active ||
      !running ||
      offline ||
      detailId ||
      !posterGroups.some((groups) => groups.length > 1) ||
      entries.some(
        (entry) => entry.state === 'queued' || entry.state === 'reading',
      ) ||
      typeof Worker === 'undefined' ||
      typeof createImageBitmap !== 'function' ||
      typeof WebAssembly === 'undefined'
    )
      return;

    const controller = new AbortController();
    const { signal } = controller;
    const attempts = paddleAttempts.current;
    let files: File[] = [];
    void (async () => {
      files = await candidatePosterFiles(
        groupInboxPosters(entries, false),
        attempts,
        signal,
      );
      if (!files.length || signal.aborted) return;
      setCheckingSimilar(true);
      const { readPaddlePosters } = await import('./paddlePosterOcr');
      if (signal.aborted) return;
      const readings = await readPaddlePosters(files, signal);
      if (signal.aborted) return;
      files.forEach((file) => attempts.add(file));
      if (readings.size)
        update((items) =>
          items.map((item) => {
            const text = readings.get(item.adjusted?.file ?? item.file);
            return item.overview && text
              ? { ...item, paddleOcrText: text }
              : item;
          }),
        );
    })()
      .catch((cause) => {
        if (signal.aborted) return;
        files.forEach((file) => attempts.add(file));
        console.warn('Local PaddleOCR could not check similar posters.', cause);
      })
      .finally(() => {
        if (!signal.aborted) setCheckingSimilar(false);
      });
    return () => {
      controller.abort();
      if (mounted.current) setCheckingSimilar(false);
    };
  }, [active, detailId, entries, offline, posterGroups, running, update]);

  const addFiles = (files: File[]) => {
    if (!files.length) return;
    if (!config) {
      setError(
        'Upload settings are still loading. Choose your photos once Upload Image is ready.',
      );
      return;
    }
    addCount.current += 1;
    const uploadedOn = seoulCalendarDate(new Date());
    setAdding(true);
    addChain.current = addChain.current
      .then(async () => {
        if (!mounted.current) return;
        setError(null);
        for (const original of files) {
          try {
            if (!mounted.current) return;
            if (
              current.current.filter((item) => !item.sourceId).length >=
                MAX_PHOTOS ||
              current.current
                .filter((item) => !item.sourceId)
                .reduce((sum, item) => sum + item.file.size, 0) +
                original.size >
                MAX_BATCH_BYTES
            ) {
              setError(
                'Use up to 3 photos and 75 MB per collection. Remove a source photo before adding more.',
              );
              break;
            }
            const { file, hash, thumbnail } = await prepareSource(
              original,
              config.max_image_bytes,
            );
            if (!mounted.current) return;
            if (current.current.some((item) => item.hash === hash)) {
              setError(`${original.name} is already in this collection.`);
              continue;
            }
            update((items) => [
              ...items,
              {
                id: crypto.randomUUID(),
                file,
                uploadedOn,
                url: URL.createObjectURL(file),
                hash,
                thumbnailUrl: URL.createObjectURL(thumbnail),
                state: 'selected',
              },
            ]);
          } catch (cause) {
            if (mounted.current)
              setError(
                `${original.name}: This photo could not be added. ${message(cause)}`,
              );
          }
        }
      })
      .catch((cause) => {
        if (mounted.current)
          setError(`This photo could not be added. ${message(cause)}`);
      })
      .finally(() => {
        addCount.current -= 1;
        if (mounted.current) setAdding(addCount.current > 0);
      });
  };
  const remove = (entry: InboxEntry) => {
    const removed = current.current.filter(
      (item) => item.id === entry.id || item.sourceId === entry.id,
    );
    if (removed.some((item) => item.id === detailId)) detail.current?.abort();
    for (const item of removed) {
      jobs.current.get(item.id)?.controller.abort();
      releaseEntry(item);
    }
    update((items) => items.filter((item) => !removed.includes(item)));
  };
  const replace = async (id: string, original: File) => {
    if (!config) return;
    const entry = current.current.find((item) => item.id === id);
    if (!entry) return;
    const uploadedOn = seoulCalendarDate(new Date());
    addCount.current += 1;
    setAdding(true);
    try {
      const prepared = await prepareSource(original, config.max_image_bytes);
      if (
        !mounted.current ||
        !current.current.some(
          (item) => item.id === id && item.file === entry.file,
        )
      )
        return;
      const removed = current.current.filter(
        (item) => item.id === id || item.sourceId === id,
      );
      for (const item of removed) {
        jobs.current.get(item.id)?.controller.abort();
        releaseEntry(item);
      }
      update((items) =>
        items
          .filter((item) => item.sourceId !== id)
          .map((item) =>
            item.id !== id
              ? item
              : {
                  id,
                  file: prepared.file,
                  uploadedOn,
                  hash: prepared.hash,
                  url: URL.createObjectURL(prepared.file),
                  thumbnailUrl: URL.createObjectURL(prepared.thumbnail),
                  sourceId: entry.sourceId,
                  label: entry.label,
                  bounds: entry.bounds,
                  outline: entry.outline,
                  state: 'queued',
                },
          ),
      );
      setRunning(true);
    } catch (cause) {
      if (mounted.current)
        setError(`The replacement photo could not be added. ${message(cause)}`);
    } finally {
      addCount.current -= 1;
      if (mounted.current) setAdding(addCount.current > 0);
    }
  };
  const stop = () => {
    setRunning(false);
    for (const job of jobs.current.values()) job.controller.abort();
    update((items) =>
      items.map((item) =>
        item.state === 'reading'
          ? { ...item, state: 'cancelled' }
          : item.state === 'queued'
            ? { ...item, state: 'selected' }
            : item,
      ),
    );
  };
  const open = async (
    entry: InboxEntry,
    target?: OverviewSection,
    kind: 'instructions' | 'comparison' = 'instructions',
  ) => {
    if (!entry.sourceId) return;
    if (detail.current) return;
    listScroll.current = window.scrollY;
    const showDetails = (result: AnalysisResult) => {
      const group = groupInboxPosters(current.current)
        .flat()
        .find(({ members }) => members.some(({ id }) => id === entry.id));
      onOpen({
        id: entry.id,
        file: entry.file,
        result,
        target,
        posterCopies: group?.members ?? [],
      });
    };
    if (entry.result && kind === 'instructions') {
      showDetails(entry.result);
      return;
    }
    const controller = new AbortController();
    detail.current = controller;
    setDetailId(entry.id);
    patch(entry.id, { error: undefined });
    try {
      // Pause new overviews, but use a free slot immediately for requested details.
      if (kind === 'comparison')
        await Promise.allSettled(
          [...jobs.current.values()].map((job) => job.promise),
        );
      else
        while (jobs.current.size >= (config?.overview_concurrency ?? 2))
          await Promise.race(
            [...jobs.current.values()].map((job) => job.promise),
          );
      if (controller.signal.aborted) return;
      if (kind === 'comparison') {
        const result = await compareImage(
          entry.adjusted?.file ?? entry.file,
          controller.signal,
        );
        if (!controller.signal.aborted && mounted.current && activeRef.current)
          onComparison(result, entry.file);
      } else {
        const result = await analyzeImage(
          entry.adjusted?.file ?? entry.file,
          controller.signal,
          model || undefined,
        );
        if (!controller.signal.aborted && mounted.current) {
          let feedbackKey: string | undefined;
          try {
            feedbackKey = await noticeFeedbackKey(result.analysis);
          } catch {
            patch(entry.id, {
              error:
                'Notice feedback could not be identified. You can still edit priorities in Settings.',
            });
          }
          if (controller.signal.aborted || !mounted.current) return;
          patch(entry.id, { result, feedbackKey });
          if (activeRef.current) showDetails(result);
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted && mounted.current)
        patch(entry.id, { error: message(cause) });
    } finally {
      if (detail.current === controller) {
        detail.current = null;
        if (mounted.current) setDetailId(null);
      }
    }
  };
  const start = () => {
    setError(null);
    update((items) =>
      items.map((entry) =>
        ['selected', 'cancelled'].includes(entry.state)
          ? { ...entry, state: 'queued' }
          : entry,
      ),
    );
    setRunning(true);
  };
  const retry = (id: string) => {
    setError(null);
    patch(id, { state: 'queued', error: undefined });
    setRunning(true);
  };
  const applyAdjustment = (id: string, file: File) => {
    const entry = current.current.find((item) => item.id === id);
    if (!entry) return;
    if (entry.adjusted) URL.revokeObjectURL(entry.adjusted.url);
    patch(id, {
      adjusted: { file, url: URL.createObjectURL(file) },
      ocrText: undefined,
      paddleOcrText: undefined,
      result: undefined,
      feedbackKey: undefined,
    });
  };
  return {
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
    dismissError: () => setError(null),
    cancelDetails: () => detail.current?.abort(),
  };
}
