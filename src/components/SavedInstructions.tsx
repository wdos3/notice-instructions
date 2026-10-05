import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CircleAlert,
  LoaderCircle,
  Trash2,
} from 'lucide-react';
import {
  deleteSavedInstruction,
  listSavedInstructions,
  type SavedInstruction,
  type SavedLibrary,
} from '../savedInstructions';

type SavedCard = { entry: SavedInstruction; previewUrl: string };
type LibraryState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      cards: SavedCard[];
      unreadable: SavedLibrary['unreadable'];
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
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const mounted = useRef(false);
  const previewUrls = useRef(new Map<string, string>());

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    const urls = new Map<string, string>();
    previewUrls.current = urls;
    void listSavedInstructions()
      .then(({ entries, unreadable }) => {
        if (cancelled) return;
        const cards = entries.map((entry) => {
          const previewUrl = URL.createObjectURL(entry.image);
          urls.set(entry.id, previewUrl);
          return { entry, previewUrl };
        });
        setLibrary({ status: 'ready', cards, unreadable });
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setLibrary({ status: 'error', message: storageMessage(error) });
      });
    return () => {
      cancelled = true;
      mounted.current = false;
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, [attempt]);

  const retry = () => {
    setDeleteError(null);
    setLibrary({ status: 'loading' });
    setAttempt((value) => value + 1);
  };

  const remove = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setDeleteError(null);
    try {
      await deleteSavedInstruction(id);
    } catch (error) {
      if (mounted.current) setDeleteError(storageMessage(error));
      return;
    } finally {
      if (mounted.current) setDeletingId(null);
    }
    if (!mounted.current) return;
    const url = previewUrls.current.get(id);
    if (url) URL.revokeObjectURL(url);
    previewUrls.current.delete(id);
    setLibrary((previous) =>
      previous.status === 'ready'
        ? {
            status: 'ready',
            cards: previous.cards.filter((item) => item.entry.id !== id),
            unreadable: previous.unreadable.filter((item) => item.id !== id),
          }
        : previous,
    );
    onChanged?.(id);
  };

  return (
    <section className="saved-library" aria-label="Saved instructions">
      <button className="text-button saved-back" type="button" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" />
        Back
      </button>
      <div className="saved-heading">
        <div>
          <h1>Saved instructions</h1>
          <p>Saved on this device. Clearing browser data removes them.</p>
        </div>
        {library.status === 'ready' &&
          library.cards.length + library.unreadable.length > 0 && (
            <span className="saved-count">
              {library.cards.length + library.unreadable.length} saved
            </span>
          )}
      </div>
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
      {deleteError && <StorageError message={deleteError} />}
      {library.status === 'ready' && library.unreadable.length > 0 && (
        <section
          className="saved-unreadable"
          aria-label="Unreadable saved items"
        >
          <h2>Some saved items couldn’t be opened.</h2>
          <ul>
            {library.unreadable.map((item, index) => (
              <li key={item.id}>
                <CircleAlert size={22} aria-hidden="true" />
                <p>{item.message}</p>
                <button
                  className="saved-delete"
                  type="button"
                  aria-label={`Delete unreadable saved item ${index + 1}`}
                  disabled={deletingId !== null}
                  onClick={() => void remove(item.id)}
                >
                  {deletingId === item.id ? (
                    <LoaderCircle
                      className="spin"
                      size={17}
                      aria-hidden="true"
                    />
                  ) : (
                    <Trash2 size={17} aria-hidden="true" />
                  )}
                  <span>{deletingId === item.id ? 'Deleting…' : 'Delete'}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {library.status === 'ready' &&
        (library.cards.length ? (
          <ul className="saved-grid">
            {library.cards.map((card) => {
              const { entry, previewUrl } = card;
              const title = entry.result.analysis.document.title_english;
              return (
                <li className="saved-card" key={entry.id}>
                  <div className="saved-cover">
                    <img
                      src={previewUrl}
                      alt={`Original notice: ${title}`}
                      loading="lazy"
                    />
                  </div>
                  <div className="saved-card-content">
                    <h2>{title}</h2>
                    <time dateTime={entry.createdAt}>
                      {new Date(entry.createdAt).toLocaleString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </time>
                    {entry.result.synthetic && (
                      <span className="saved-sample">Sample notice</span>
                    )}
                    <div className="saved-card-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        aria-label={`Open instructions: ${title}`}
                        disabled={deletingId === entry.id}
                        onClick={() => onOpen(entry)}
                      >
                        Open instructions
                        <ArrowRight size={16} aria-hidden="true" />
                      </button>
                      <button
                        className="saved-delete"
                        type="button"
                        aria-label={`Delete saved instructions: ${title}`}
                        disabled={deletingId !== null}
                        onClick={() => void remove(entry.id)}
                      >
                        {deletingId === entry.id ? (
                          <LoaderCircle
                            className="spin"
                            size={17}
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 size={17} aria-hidden="true" />
                        )}
                        <span>
                          {deletingId === entry.id ? 'Deleting…' : 'Delete'}
                        </span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : library.unreadable.length === 0 ? (
          <div className="saved-empty">
            <Bookmark size={35} strokeWidth={1.5} aria-hidden="true" />
            <h2>No saved instructions yet.</h2>
            <p>Open a notice and choose Save instructions to keep it here.</p>
          </div>
        ) : null)}
    </section>
  );
}
