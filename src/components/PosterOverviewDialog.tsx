import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { PosterNumbers, type NumberedPoster } from './NoticeBoardPhoto';

export function PosterOverviewDialog({
  number,
  title,
  posters,
  trigger,
  onSelect,
  onClose,
  children,
}: {
  number: number;
  title: string;
  posters: NumberedPoster[];
  trigger: HTMLButtonElement;
  onSelect: (id: string) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const element = dialog.current!;
    if (typeof element.showModal === 'function') element.showModal();
    else element.open = true;
    return () => {
      element.close?.();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);

  useEffect(() => {
    dialog.current!.scrollTop = 0;
    close.current?.focus({ preventScroll: true });
  }, [number]);

  return (
    <dialog
      ref={dialog}
      className="source-dialog inbox-poster-dialog"
      aria-label={`Poster ${number}: ${title}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="inbox-poster-dialog-content">
        <div className="source-dialog-heading">
          <h2>Poster {number}</h2>
          <button
            ref={close}
            type="button"
            className="icon-button"
            aria-label="Close overview"
            onClick={onClose}
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        {children}
        {posters.length > 1 && (
          <PosterNumbers
            posters={posters}
            selected={number}
            onSelect={onSelect}
          />
        )}
      </div>
    </dialog>
  );
}
