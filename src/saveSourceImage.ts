const examplePaths = new Set([
  '/demos/research.svg',
  '/demos/scholarship.svg',
  '/demos/event.svg',
]);

/** Save built-in vector examples as inert PNGs; uploaded photos keep their bytes. */
export async function prepareExampleForSaving(path: string): Promise<Blob> {
  if (!examplePaths.has(path))
    throw new Error('This example image could not be saved.');
  const image = new Image();
  image.src = path;
  try {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context || !canvas.width || !canvas.height)
      throw new Error('Image unavailable.');
    context.drawImage(image, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Image unavailable.'));
      }, 'image/png'),
    );
  } catch {
    throw new Error('The example image could not be saved. Please try again.');
  }
}
