import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AnalysisResult,
  ComparisonResult,
  PublicConfig,
} from '../shared/schema';
import type { OverviewResult, OverviewSection } from '../shared/overview';
import { analyzeImage, compareImage, readOverview } from './api';
import { createImagePreview } from './imageUpload';
import { noticeFeedbackKey } from './profile';

const MAX_IMAGES = 10;
const MAX_BATCH_BYTES = 100 * 1024 * 1024;
export type InboxEntry = {
  id: string;
  file: File;
  url: string;
  hash: string;
  thumbnailUrl: string;
  adjusted?: { file: File; url: string };
  state: 'selected' | 'queued' | 'reading' | 'ready' | 'failed' | 'cancelled';
  overview?: OverviewResult;
  result?: AnalysisResult;
  error?: string;
  feedbackKey?: string;
};
export type OpenInboxNotice = {
  id: string;
  file: File;
  result: AnalysisResult;
  target?: OverviewSection;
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
      for (const entry of current.current) {
        URL.revokeObjectURL(entry.url);
        URL.revokeObjectURL(entry.thumbnailUrl);
        if (entry.adjusted) URL.revokeObjectURL(entry.adjusted.url);
      }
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
      const controller = new AbortController();
      const promise = readOverview(
        entry.adjusted?.file ?? entry.file,
        controller.signal,
      )
        .then((result) => {
          if (!controller.signal.aborted && mounted.current)
            patch(entry.id, {
              overview: result,
              state: 'ready',
              error: undefined,
            });
        })
        .catch((cause) => {
          if (!controller.signal.aborted && mounted.current)
            patch(entry.id, { state: 'failed', error: message(cause) });
        })
        .finally(() => {
          jobs.current.delete(entry.id);
          if (mounted.current) setTick((value) => value + 1);
        });
      jobs.current.set(entry.id, { controller, promise });
      patch(entry.id, { state: 'reading', error: undefined });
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
    config?.overview_concurrency,
  ]);

  const addFiles = (files: File[]) => {
    if (!files.length) return;
    if (!config) {
      setError(
        'Upload settings are still loading. Choose your photos once Upload Image is ready.',
      );
      return;
    }
    addCount.current += 1;
    setAdding(true);
    addChain.current = addChain.current
      .then(async () => {
        if (!mounted.current) return;
        setError(null);
        for (const original of files) {
          try {
            if (!mounted.current) return;
            const supportedName = /\.(jpe?g|png|webp)$/i.test(original.name);
            if (
              (!['image/jpeg', 'image/png', 'image/webp'].includes(
                original.type,
              ) &&
                (original.type || !supportedName)) ||
              /\.(heic|heif)$/i.test(original.name)
            ) {
              setError(
                `${original.name}: Choose a JPG, JPEG, PNG, or WEBP image. HEIC photos must be exported as JPG.`,
              );
              continue;
            }
            if (!original.size || original.size > config.max_image_bytes) {
              setError(
                `${original.name}: Choose a nonempty image up to ${Math.round(config.max_image_bytes / 1024 / 1024)} MB.`,
              );
              continue;
            }
            if (
              current.current.length >= MAX_IMAGES ||
              current.current.reduce((sum, item) => sum + item.file.size, 0) +
                original.size >
                MAX_BATCH_BYTES
            ) {
              setError(
                'Use up to 10 images and 100 MB per collection. Remove a notice before adding more.',
              );
              break;
            }
            const digest = await crypto.subtle.digest(
              'SHA-256',
              await original.arrayBuffer(),
            );
            if (!mounted.current) return;
            const hash = Array.from(new Uint8Array(digest), (byte) =>
              byte.toString(16).padStart(2, '0'),
            ).join('');
            if (current.current.some((item) => item.hash === hash)) {
              setError(`${original.name} is already in this collection.`);
              continue;
            }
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
            const thumbnail = await createImagePreview(file);
            if (!mounted.current) return;
            update((items) => [
              ...items,
              {
                id: crypto.randomUUID(),
                file,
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
    jobs.current.get(entry.id)?.controller.abort();
    URL.revokeObjectURL(entry.url);
    URL.revokeObjectURL(entry.thumbnailUrl);
    if (entry.adjusted) URL.revokeObjectURL(entry.adjusted.url);
    update((items) => items.filter((item) => item.id !== entry.id));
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
    if (detail.current) return;
    listScroll.current = window.scrollY;
    if (entry.result && kind === 'instructions') {
      onOpen({ id: entry.id, file: entry.file, result: entry.result, target });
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
          if (activeRef.current)
            onOpen({ id: entry.id, file: entry.file, result, target });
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
    patch(id, { state: 'queued', error: undefined });
    setRunning(true);
  };
  const applyAdjustment = (id: string, file: File) => {
    const entry = current.current.find((item) => item.id === id);
    if (!entry) return;
    if (entry.adjusted) URL.revokeObjectURL(entry.adjusted.url);
    patch(id, { adjusted: { file, url: URL.createObjectURL(file) } });
  };
  return {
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
    dismissError: () => setError(null),
    cancelDetails: () => detail.current?.abort(),
  };
}
