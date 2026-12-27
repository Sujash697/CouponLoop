const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function prepareCouponImage(file: File): Promise<File> {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error('Use a JPG, PNG or WebP screenshot.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Screenshot must be smaller than 5 MB.');
  }

  // Remove metadata and reduce large screenshots before upload.
  const bitmap = await createImageBitmap(file);
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare this screenshot.');
  ctx.drawImage(bitmap, 0, 0, width, height);

  const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Could not prepare this screenshot.'))),
      outputType,
      0.82,
    );
  });

  return new File([blob], file.name.replace(/\.[^.]+$/, outputType === 'image/png' ? '.png' : '.jpg'), {
    type: outputType,
  });
}
