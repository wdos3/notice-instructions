import { useEffect, useRef, useState } from 'react';
import { RotateCw, X, ZoomIn } from 'lucide-react';
import {
  editPhoto,
  editedPhotoGeometry,
  fullPhoto,
  type PhotoEdit,
} from '../photoEdit';
import './PhotoEditor.css';

export function PhotoEditor({
  file,
  url,
  onApply,
  onClose,
}: {
  file: File;
  url: string;
  onApply: (file: File) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [source, setSource] = useState<HTMLImageElement | null>(null);
  const [edit, setEdit] = useState<PhotoEdit>(() => structuredClone(fullPhoto));
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      controller.current?.abort();
      element?.close();
    };
  }, []);
  useEffect(() => {
    let active = true;
    const image = new Image();
    image.src = url;
    void image
      .decode()
      .then(() => {
        editedPhotoGeometry(image.naturalWidth, image.naturalHeight, fullPhoto);
        if (active) setSource(image);
      })
      .catch(() => {
        if (active)
          setError(
            'This photo could not be opened for editing. Try a smaller JPG, PNG, or WEBP image.',
          );
      });
    return () => {
      active = false;
      image.src = '';
    };
  }, [url]);
  useEffect(() => {
    const canvas = preview.current;
    const context = canvas?.getContext('2d');
    if (!source || !canvas || !context) return;
    const turns = edit.quarterTurns;
    const geometry = editedPhotoGeometry(
      source.naturalWidth,
      source.naturalHeight,
      { ...fullPhoto, quarterTurns: turns },
    );
    const scale = Math.min(
      1,
      (1000 * zoom) / Math.max(geometry.rotatedWidth, geometry.rotatedHeight),
    );
    canvas.width = Math.round(geometry.rotatedWidth * scale);
    canvas.height = Math.round(geometry.rotatedHeight * scale);
    context.save();
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate((turns * Math.PI) / 2);
    context.drawImage(
      source,
      (-source.naturalWidth * scale) / 2,
      (-source.naturalHeight * scale) / 2,
      source.naturalWidth * scale,
      source.naturalHeight * scale,
    );
    context.restore();
    const left = (canvas.width * edit.crop.left) / 100;
    const top = (canvas.height * edit.crop.top) / 100;
    const right = (canvas.width * edit.crop.right) / 100;
    const bottom = (canvas.height * edit.crop.bottom) / 100;
    context.fillStyle = 'rgba(0, 0, 0, 0.65)';
    context.fillRect(0, 0, canvas.width, top);
    context.fillRect(0, bottom, canvas.width, canvas.height - bottom);
    context.fillRect(0, top, left, bottom - top);
    context.fillRect(right, top, canvas.width - right, bottom - top);
    context.strokeStyle = '#ffffff';
    context.lineWidth = 2;
    context.strokeRect(left, top, right - left, bottom - top);
  }, [source, edit, zoom]);
  const close = () => {
    controller.current?.abort();
    onClose();
  };
  const apply = async () => {
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setError(null);
    try {
      const next = await editPhoto(file, edit, request.signal);
      if (!request.signal.aborted) onApply(next);
    } catch (failure) {
      if (!request.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : 'The photo could not be edited.',
        );
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      className="photo-editor"
      aria-labelledby="photo-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="photo-editor-header">
        <h2 id="photo-editor-title">Adjust photo</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close photo editor"
          onClick={close}
          autoFocus
        >
          <X size={22} />
        </button>
      </div>
      <div className="photo-editor-preview">
        <div style={{ width: `${zoom * 100}%` }}>
          <canvas
            ref={preview}
            role="img"
            aria-label="Notice crop preview: shaded edges will be removed"
          />
        </div>
      </div>
      <p>
        Move the edges around the notice. Shaded areas are excluded. The
        original stays available.
      </p>
      <div className="photo-editor-controls">
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={() =>
            setEdit({
              ...structuredClone(fullPhoto),
              quarterTurns: (edit.quarterTurns + 1) % 4,
            })
          }
        >
          <RotateCw size={18} /> Rotate
        </button>
        <label>
          <ZoomIn size={18} /> Preview zoom
          <input
            type="range"
            min="1"
            max="3"
            step="0.25"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>
        {(Object.keys(edit.crop) as Array<keyof PhotoEdit['crop']>).map(
          (edge) => (
            <label key={edge}>
              {edge[0].toUpperCase() + edge.slice(1)} edge
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={edit.crop[edge]}
                disabled={busy}
                onChange={(event) =>
                  setEdit({
                    ...edit,
                    crop: { ...edit.crop, [edge]: Number(event.target.value) },
                  })
                }
              />
              <output>{edit.crop[edge]}%</output>
            </label>
          ),
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="photo-editor-actions">
        <button
          type="button"
          className="primary-button"
          disabled={busy || !source}
          onClick={() => void apply()}
        >
          {busy ? 'Preparing…' : 'Use adjusted photo'}
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={() => {
            setEdit(structuredClone(fullPhoto));
            setZoom(1);
          }}
        >
          Reset
        </button>
        <button type="button" className="text-button" onClick={close}>
          Cancel
        </button>
      </div>
    </dialog>
  );
}
