type StillCamera = { takePhoto(): Promise<Blob> };
type StillCameraConstructor = new (track: MediaStreamTrack) => StillCamera;

export function stopCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function cameraError(error: unknown): string {
  const name =
    error instanceof Error || error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Camera access was blocked. Allow camera access in your browser settings, or upload a photo.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'No available camera was found. You can upload a photo instead.';
  if (name === 'NotReadableError' || name === 'AbortError')
    return 'The camera could not start. Close other apps using it, then try again or upload a photo.';
  return 'The camera could not start. Try again, or upload a photo instead.';
}

export async function captureCameraPhoto(
  video: HTMLVideoElement,
  track: MediaStreamTrack,
): Promise<{ file: File; fromVideo: boolean }> {
  const StillCapture = (
    globalThis as typeof globalThis & {
      ImageCapture?: StillCameraConstructor;
    }
  ).ImageCapture;
  let blob: Blob | null = null;
  if (StillCapture) {
    try {
      const photo = await new StillCapture(track).takePhoto();
      if (
        photo.size &&
        ['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)
      )
        blob = photo;
    } catch {
      // Driver/browser still capture can fail even with working video. The
      // review view explicitly identifies the full-frame video fallback.
    }
  }
  const fromVideo = !blob;
  if (!blob) {
    if (!video.videoWidth || !video.videoHeight)
      throw new Error('The camera image is not ready. Please try again.');
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context)
      throw new Error(
        'This browser could not capture the photo. Upload a photo instead.',
      );
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.95),
    );
    if (!blob?.size)
      throw new Error(
        'The photo could not be captured. Try again or upload a photo.',
      );
  }
  const extension =
    blob.type === 'image/png'
      ? 'png'
      : blob.type === 'image/webp'
        ? 'webp'
        : 'jpg';
  return {
    file: new File([blob], `notice-photo-${Date.now()}.${extension}`, {
      type: blob.type,
    }),
    fromVideo,
  };
}
