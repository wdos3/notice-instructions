export type PhotoEdit = {
  quarterTurns: number;
  crop: { left: number; top: number; right: number; bottom: number };
};

export const fullPhoto: PhotoEdit = {
  quarterTurns: 0,
  crop: { left: 0, top: 0, right: 100, bottom: 100 },
};

export function editedPhotoGeometry(
  width: number,
  height: number,
  edit: PhotoEdit,
) {
  const { left, top, right, bottom } = edit.crop;
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width * height > 60_000_000 ||
    !Number.isInteger(edit.quarterTurns) ||
    ![left, top, right, bottom].every(
      (value) => Number.isFinite(value) && value >= 0 && value <= 100,
    ) ||
    right - left < 5 ||
    bottom - top < 5
  )
    throw new Error('Choose a crop that includes the notice.');
  const turns = ((edit.quarterTurns % 4) + 4) % 4;
  const rotatedWidth = turns % 2 ? height : width;
  const rotatedHeight = turns % 2 ? width : height;
  const x = Math.round((rotatedWidth * left) / 100);
  const y = Math.round((rotatedHeight * top) / 100);
  const cropWidth = Math.max(1, Math.round((rotatedWidth * right) / 100) - x);
  const cropHeight = Math.max(
    1,
    Math.round((rotatedHeight * bottom) / 100) - y,
  );
  return {
    turns,
    rotatedWidth,
    rotatedHeight,
    x,
    y,
    width: cropWidth,
    height: cropHeight,
  };
}

/** The edited copy is for analysis; the caller keeps the original source bytes. */
export async function editPhoto(
  file: File,
  edit: PhotoEdit,
  signal: AbortSignal,
): Promise<File> {
  signal.throwIfAborted();
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    const geometry = editedPhotoGeometry(
      image.naturalWidth,
      image.naturalHeight,
      edit,
    );
    const rotated = document.createElement('canvas');
    rotated.width = geometry.rotatedWidth;
    rotated.height = geometry.rotatedHeight;
    const rotation = rotated.getContext('2d');
    if (!rotation)
      throw new Error('Photo editing is unavailable in this browser.');
    rotation.translate(rotated.width / 2, rotated.height / 2);
    rotation.rotate((geometry.turns * Math.PI) / 2);
    rotation.drawImage(
      image,
      -image.naturalWidth / 2,
      -image.naturalHeight / 2,
    );
    const output = document.createElement('canvas');
    output.width = geometry.width;
    output.height = geometry.height;
    const context = output.getContext('2d');
    if (!context)
      throw new Error('Photo editing is unavailable in this browser.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, output.width, output.height);
    context.drawImage(
      rotated,
      geometry.x,
      geometry.y,
      geometry.width,
      geometry.height,
      0,
      0,
      output.width,
      output.height,
    );
    const blob = await new Promise<Blob | null>((resolve) =>
      output.toBlob(resolve, 'image/jpeg', 0.95),
    );
    signal.throwIfAborted();
    if (!blob?.size)
      throw new Error('The edited photo could not be prepared. Try again.');
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}-edited.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    });
  } finally {
    image.src = '';
    URL.revokeObjectURL(url);
  }
}
