import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Camera, CircleAlert, LoaderCircle, Upload, X } from 'lucide-react';
import { cameraError, captureCameraPhoto, stopCamera } from '../camera';

type Photo = { file: File; url: string; fromVideo: boolean };

export function CameraCapture({
  onPhoto,
  onClose,
  onUpload,
}: {
  onPhoto: (file: File) => void;
  onClose: () => void;
  onUpload: () => void;
}) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const photoUrl = useRef<string | null>(null);
  const removeEndedListeners = useRef<() => void>(() => {});
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<
    'starting' | 'live' | 'capturing' | 'review' | 'error'
  >('starting');
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const releaseCamera = useCallback(() => {
    removeEndedListeners.current();
    removeEndedListeners.current = () => {};
    stopCamera(stream.current);
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    const version = ++generation.current;
    let active = true;
    const fail = (message: string) => {
      if (!active || version !== generation.current) return;
      generation.current += 1;
      releaseCamera();
      setError(message);
      setPhase('error');
    };
    const start = async () => {
      // Defer permission work until setup is active, including React's
      // development-only setup/cleanup probe.
      await Promise.resolve();
      if (!active || version !== generation.current) return;
      if (
        window.isSecureContext === false ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        fail(
          'Live camera is unavailable here. Open this site in a browser over HTTPS, or upload a photo.',
        );
        return;
      }
      try {
        const next = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 4096 },
            height: { ideal: 3072 },
          },
        });
        if (!active || version !== generation.current) {
          stopCamera(next);
          return;
        }
        stream.current = next;
        const element = video.current;
        if (!element || !next.getVideoTracks().length) {
          fail('The camera has no video image. Try again or upload a photo.');
          return;
        }
        const ended = () =>
          fail('The camera stopped. Try again or upload a photo.');
        next
          .getVideoTracks()
          .forEach((track) => track.addEventListener('ended', ended));
        removeEndedListeners.current = () =>
          next
            .getVideoTracks()
            .forEach((track) => track.removeEventListener('ended', ended));
        element.srcObject = next;
        await element.play();
      } catch (failure) {
        fail(cameraError(failure));
      }
    };
    const pause = () =>
      fail('The camera paused when you left this page. Try camera again.');
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') pause();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', pause);
    void start();
    return () => {
      active = false;
      generation.current += 1;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', pause);
      releaseCamera();
    };
  }, [attempt, releaseCamera]);

  useEffect(
    () => () => {
      if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    },
    [],
  );

  const restart = () => {
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    photoUrl.current = null;
    setPhoto(null);
    setError(null);
    setPhase('starting');
    setAttempt((value) => value + 1);
  };

  const leaveCamera = (next: () => void) => {
    generation.current += 1;
    releaseCamera();
    dialog.current?.close();
    next();
  };

  const capture = async () => {
    const element = video.current;
    const track = stream.current?.getVideoTracks()[0];
    if (!element || !track || phase !== 'live') return;
    const version = generation.current;
    setPhase('capturing');
    setError(null);
    try {
      const captured = await captureCameraPhoto(element, track);
      if (generation.current !== version) return;
      generation.current += 1;
      releaseCamera();
      const url = URL.createObjectURL(captured.file);
      photoUrl.current = url;
      setPhoto({ ...captured, url });
      setPhase('review');
    } catch (failure) {
      if (generation.current !== version) return;
      generation.current += 1;
      releaseCamera();
      setError(
        failure instanceof Error
          ? failure.message
          : 'The photo could not be captured. Try again or upload a photo.',
      );
      setPhase('error');
    }
  };

  return (
    <dialog
      ref={dialog}
      className="camera-dialog"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        leaveCamera(onClose);
      }}
    >
      <div className="camera-header">
        <h2 id={headingId}>
          {photo ? 'Check your photo' : 'Take a notice photo'}
        </h2>
        <button
          className="icon-button"
          type="button"
          aria-label="Close camera"
          onClick={() => leaveCamera(onClose)}
          autoFocus
        >
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      <div className="camera-view">
        {photo ? (
          <img src={photo.url} alt="Captured notice photo" />
        ) : (
          <video
            ref={video}
            playsInline
            autoPlay
            muted
            aria-label="Live camera preview"
            onCanPlay={() => {
              if (
                phase === 'starting' &&
                stream.current &&
                video.current?.videoWidth
              )
                setPhase('live');
            }}
            onError={() => {
              generation.current += 1;
              releaseCamera();
              setError(
                'The camera image could not be displayed. Try again or upload a photo.',
              );
              setPhase('error');
            }}
          />
        )}
        {phase === 'starting' && (
          <p className="camera-status" role="status">
            <LoaderCircle className="spin" size={23} aria-hidden="true" />
            Opening camera… Allow camera access when asked.
          </p>
        )}
        {phase === 'capturing' && (
          <p className="camera-status" role="status">
            Capturing photo…
          </p>
        )}
      </div>
      {error && (
        <p className="camera-error" role="alert">
          <CircleAlert size={22} aria-hidden="true" />
          {error}
        </p>
      )}
      <p className="camera-tip">
        {photo?.fromVideo
          ? 'This photo uses the live camera resolution. Check that small text is readable.'
          : 'Keep the whole notice in view and check that small text is sharp.'}
      </p>
      <div className="camera-actions">
        {photo ? (
          <>
            <button
              className="primary-button"
              type="button"
              onClick={() => leaveCamera(() => onPhoto(photo.file))}
            >
              Use photo
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={restart}
            >
              Retake photo
            </button>
          </>
        ) : phase === 'error' ? (
          <button className="primary-button" type="button" onClick={restart}>
            Try camera again
          </button>
        ) : (
          <button
            className="primary-button"
            type="button"
            disabled={phase !== 'live'}
            onClick={() => void capture()}
          >
            <Camera size={19} aria-hidden="true" />
            Capture photo
          </button>
        )}
        <button
          className="secondary-button"
          type="button"
          onClick={() => leaveCamera(onUpload)}
        >
          <Upload size={18} aria-hidden="true" />
          Upload Image
        </button>
        <button
          className="text-button"
          type="button"
          onClick={() => leaveCamera(onClose)}
        >
          Cancel
        </button>
      </div>
    </dialog>
  );
}
