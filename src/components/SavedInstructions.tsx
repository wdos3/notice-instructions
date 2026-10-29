import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CircleAlert,
  Download,
  Image,
  LoaderCircle,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deleteSavedInstruction,
  exportSavedInstructions,
  getSavedInstruction,
  importSavedInstructions,
  listSavedInstructionPage,
  type SavedInstruction,
  type SavedInstructionPage,
  type SavedInstructionSummary,
} from '../savedInstructions';

type SavedCard = { entry: SavedInstructionSummary; previewUrl: string | null };
type LibraryState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      cards: SavedCard[];
      nextCursor: SavedInstructionPage['nextCursor'];
      total: number;
    };

type SavedInstructionsProps = {
  onOpen: (entry: SavedInstruction) => void;
  onBack: () => void;
  onChanged?: (deletedId: string) => void;
};

function storageMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Saved instructions could not be opened. Please try again.';
}

function StorageError({ message }: { message: string }) {
  return (
    <div className="error-notice saved-error" role="alert">
      <CircleAlert size={22} aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}

export function SavedInstructions({
  onOpen,
  onBack,
  onChanged,
}: SavedInstructionsProps) {
  const [library, setLibrary] = useState<LibraryState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const mounted = useRef(false);
  const previewUrls = useRef(new Map<string, string>());
  const importInput = useRef<HTMLInputElement>(null);

  function makeCards(entries: SavedInstructionSummary[]): SavedCard[] {
    return entries.map((entry) => {
      const previewUrl = entry.thumbnail
        ? URL.createObjectURL(entry.thumbnail)
        : null;
      if (previewUrl) previewUrls.current.set(entry.id, previewUrl);
      return { entry, previewUrl };
    });
  }

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    const urls = new Map<string, string>();
    previewUrls.current = urls;
    void listSavedInstructionPage()
      .then((page) => {
        if (cancelled) return;
        setLibrary({
          status: 'ready',
          cards: makeCards(page.entries),
          nextCursor: page.nextCursor,
          total: page.total,
        });
      })
      .catch((failure: unknown) => {
        if (!cancelled)
          setLibrary({ status: 'error', message: storageMessage(failure) });
      });
    return () => {
      cancelled = true;
      mounted.current = false;
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, [attempt]);

  const retry = () => {
    setError(null);
    setLibrary({ status: 'loading' });
    setAttempt((value) => value + 1);
  };

  async function operation(key: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      await action();
    } catch (failure) {
      if (mounted.current) setError(storageMessage(failure));
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  const remove = (id: string) =>
    operation(`delete:${id}`, async () => {
      await deleteSavedInstruction(id);
      if (!mounted.current) return;
      const url = previewUrls.current.get(id);
      if (url) URL.revokeObjectURL(url);
      previewUrls.current.delete(id);
      setLibrary((previous) =>
        previous.status === 'ready'
          ? {
              ...previous,
              cards: previous.cards.filter((item) => item.entry.id !== id),
              total: Math.max(0, previous.total - 1),
            }
          : previous,
      );
      onChanged?.(id);
    });

  const open = (id: string) =>
    operation(`open:${id}`, async () => {
      const entry = await getSavedInstruction(id);
      if (mounted.current) onOpen(entry);
    });

  const more = () =>
    operation('more', async () => {
      if (library.status !== 'ready' || !library.nextCursor) return;
      const page = await listSavedInstructionPage({
        cursor: library.nextCursor,
      });
      if (!mounted.current) return;
      const known = new Set(library.cards.map((card) => card.entry.id));
      const cards = makeCards(
        page.entries.filter((entry) => !known.has(entry.id)),
      );
      setLibrary((previous) =>
        previous.status === 'ready'
          ? {
              ...previous,
              cards: [...previous.cards, ...cards],
              nextCursor: page.nextCursor,
              total: page.total,
            }
          : previous,
      );
    });

  const exportBackup = () =>
    operation('export', async () => {
      const backup = await exportSavedInstructions();
      if (!mounted.current) return;
      const url = URL.createObjectURL(backup);
      const link = document.createElement('a');
      link.href = url;
      link.download = `visnotice-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setMessage(
        'Backup downloaded. It includes the original photos; keep it somewhere private.',
      );
    });

  const importBackup = (file: File) =>
    operation('import', async () => {
      const { imported } = await importSavedInstructions(file);
      if (!mounted.current) return;
      retry();
      setMessage(
        `${imported} ${imported === 1 ? 'notice' : 'notices'} imported on this device.`,
      );
    });

  const readable =
    library.status === 'ready'
      ? library.cards.filter((card) => !card.entry.unreadableMessage)
      : [];
  const unreadable =
    library.status === 'ready'
      ? library.cards.filter((card) => card.entry.unreadableMessage)
      : [];

  return (
    <section className="saved-library" aria-label="Saved instructions">
      <button
        className="text-button saved-back"
        type="button"
        onClick={onBack}
        disabled={busy !== null}
      >
        <ArrowLeft size={18} aria-hidden="true" />
        Back
      </button>
      <div className="saved-heading">
        <div>
          <h1>Saved instructions</h1>
          <p>Saved on this device. Clearing browser data removes them.</p>
        </div>
        {library.status === 'ready' && library.total > 0 && (
          <span className="saved-count">{library.total} saved</span>
        )}
      </div>
      <div className="saved-backup-actions">
        <button
          className="secondary-button"
          type="button"
          onClick={() => void exportBackup()}
          disabled={
            busy !== null || library.status !== 'ready' || !library.total
          }
        >
          <Download size={17} aria-hidden="true" />
          {busy === 'export' ? 'Preparing backup…' : 'Export backup'}
        </button>
        <button
          className="secondary-button"
          type="button"
          onClick={() => importInput.current?.click()}
          disabled={busy !== null}
        >
          <Upload size={17} aria-hidden="true" />
          {busy === 'import' ? 'Importing…' : 'Import backup'}
        </button>
        <input
          ref={importInput}
          type="file"
          accept="application/json,.json"
          aria-label="Import VisNotice backup"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void importBackup(file);
          }}
        />
      </div>
      {message && (
        <p className="saved-backup-message" role="status">
          {message}
        </p>
      )}
      {library.status === 'loading' && (
        <div className="saved-loading" role="status">
          <LoaderCircle className="spin" size={23} aria-hidden="true" />
          Loading saved instructions…
        </div>
      )}
      {library.status === 'error' && (
        <div className="saved-load-error">
          <StorageError message={library.message} />
          <button className="secondary-button" type="button" onClick={retry}>
            Try again
          </button>
        </div>
      )}
      {error && <StorageError message={error} />}
      {unreadable.length > 0 && (
        <section
          className="saved-unreadable"
          aria-label="Unreadable saved items"
        >
          <h2>Some saved items couldn’t be opened.</h2>
          <ul>
            {unreadable.map(({ entry }, index) => (
              <li key={entry.id}>
                <CircleAlert size={22} aria-hidden="true" />
                <p>{entry.unreadableMessage}</p>
                <button
                  className="saved-delete"
                  type="button"
                  aria-label={`Delete unreadable saved item ${index + 1}`}
                  disabled={busy !== null}
                  onClick={() => void remove(entry.id)}
                >
                  {busy === `delete:${entry.id}` ? (
                    <LoaderCircle
                      className="spin"
                      size={17}
                      aria-hidden="true"
                    />
                  ) : (
                    <Trash2 size={17} aria-hidden="true" />
                  )}
                  <span>
                    {busy === `delete:${entry.id}` ? 'Deleting…' : 'Delete'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {readable.length > 0 && (
        <ul className="saved-grid">
          {readable.map(({ entry, previewUrl }) => (
            <li className="saved-card" key={entry.id}>
              <div className="saved-cover">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={`Original notice: ${entry.title}`}
                    loading="lazy"
                  />
                ) : (
                  <Image
                    size={35}
                    aria-label="Original photo available when opened"
                  />
                )}
              </div>
              <div className="saved-card-content">
                <h2>{entry.title}</h2>
                <time dateTime={entry.createdAt}>
                  {new Date(entry.createdAt).toLocaleString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </time>
                {entry.synthetic && (
                  <span className="saved-sample">Sample notice</span>
                )}
                <div className="saved-card-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    aria-label={`Open instructions: ${entry.title}`}
                    disabled={busy !== null}
                    onClick={() => void open(entry.id)}
                  >
                    {busy === `open:${entry.id}`
                      ? 'Opening…'
                      : 'Open instructions'}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                  <button
                    className="saved-delete"
                    type="button"
                    aria-label={`Delete saved instructions: ${entry.title}`}
                    disabled={busy !== null}
                    onClick={() => void remove(entry.id)}
                  >
                    {busy === `delete:${entry.id}` ? (
                      <LoaderCircle
                        className="spin"
                        size={17}
                        aria-hidden="true"
                      />
                    ) : (
                      <Trash2 size={17} aria-hidden="true" />
                    )}
                    <span>
                      {busy === `delete:${entry.id}` ? 'Deleting…' : 'Delete'}
                    </span>
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {library.status === 'ready' && !library.total && (
        <div className="saved-empty">
          <Bookmark size={35} strokeWidth={1.5} aria-hidden="true" />
          <h2>No saved instructions yet.</h2>
          <p>Open a notice and choose Save instructions to keep it here.</p>
        </div>
      )}
      {library.status === 'ready' && library.nextCursor && (
        <button
          className="secondary-button saved-load-more"
          type="button"
          disabled={busy !== null}
          onClick={() => void more()}
        >
          {busy === 'more' ? 'Loading…' : 'Load more'}
        </button>
      )}
    </section>
  );
}
