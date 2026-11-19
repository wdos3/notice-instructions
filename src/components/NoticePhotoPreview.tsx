import { useEffect, useRef, useState } from 'react';
import { X, ZoomIn } from 'lucide-react';

export function NoticePhotoPreview({
  title,
  url,
  originalUrl,
  retakeReason,
  onClose,
}: {
  title: string;
  url: string;
  originalUrl?: string;
  retakeReason?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [zoom, setZoom] = useState(100);

  useEffect(() => {
    const element = dialog.current!;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="source-dialog notice-photo-dialog"
      aria-label="Photo preview"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="source-dialog-heading">
        <h2>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close photo preview"
          onClick={onClose}
          autoFocus
        >
          <X size={24} aria-hidden="true" />
        </button>
      </div>
      {retakeReason && <p className="inbox-check">{retakeReason}</p>}
      {originalUrl && (
        <button
          type="button"
          className="text-button photo-preview-toggle"
          onClick={() => {
            setShowOriginal(!showOriginal);
            setZoom(100);
            viewport.current?.scrollTo(0, 0);
          }}
        >
          {showOriginal ? 'Show poster crop' : 'Show original photo'}
        </button>
      )}
      <label className="source-zoom">
        <ZoomIn size={19} aria-hidden="true" /> Zoom
        <input
          type="range"
          min="100"
          max="400"
          step="25"
          value={zoom}
          onChange={(event) => setZoom(Number(event.target.value))}
        />
        <output>{zoom}%</output>
      </label>
      <div
        ref={viewport}
        className="source-image-viewport"
        role="region"
        aria-label="Notice photo"
        tabIndex={0}
      >
        <img
          src={showOriginal ? originalUrl : url}
          alt={showOriginal ? 'Original board photo' : 'Enlarged notice photo'}
          style={{ width: `${zoom}%` }}
        />
      </div>
    </dialog>
  );
}
