import { supabase } from './supabase';

export interface CoverBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_COVER_BYTES = 5 * 1024 * 1024;

export interface CategoryCoverPalette {
  bg: string;
  bgEnd: string;
  accent: string;
  text: string;
}

// Cohesive warm vintage-bazaar gradient palette (zero purple).
const CATEGORY_PALETTES: Record<string, CategoryCoverPalette> = {
  'Food & dining': { bg: '#C8372D', bgEnd: '#8E221A', accent: '#F2B134', text: '#FFFDF8' },
  Groceries: { bg: '#1F5C46', bgEnd: '#133C2D', accent: '#F2B134', text: '#FFFDF8' },
  Fashion: { bg: '#2A1B14', bgEnd: '#573626', accent: '#F2B134', text: '#FFFDF8' },
  Beauty: { bg: '#A63A48', bgEnd: '#6E222C', accent: '#F8DFC1', text: '#FFFDF8' },
  Travel: { bg: '#214E61', bgEnd: '#13313D', accent: '#F2B134', text: '#FFFDF8' },
  Electronics: { bg: '#2E3D4B', bgEnd: '#1B252E', accent: '#F2B134', text: '#FFFDF8' },
  Entertainment: { bg: '#B44D18', bgEnd: '#77310D', accent: '#F8DFC1', text: '#FFFDF8' },
  Health: { bg: '#236148', bgEnd: '#163E2E', accent: '#F8EAC8', text: '#FFFDF8' },
  Other: { bg: '#5D4635', bgEnd: '#3B2B1F', accent: '#F2B134', text: '#FFFDF8' },
};

export function getCategoryCoverPalette(category: string): CategoryCoverPalette {
  return CATEGORY_PALETTES[category] ?? CATEGORY_PALETTES.Other;
}

export function getBrandInitial(brand: string): string {
  const cleaned = brand.trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() : '?';
}

export function getPublicCoverUrl(coverPath: string | null | undefined): string | null {
  if (!coverPath || !supabase) return null;
  const { data } = supabase.storage.from('coupon-covers').getPublicUrl(coverPath);
  return data.publicUrl || null;
}

export async function cropCoverFromBitmap(
  source: ImageBitmap | HTMLImageElement,
  box: CoverBox,
  fileName = 'cover.jpg',
): Promise<File> {
  const srcW = source.width;
  const srcH = source.height;
  if (srcW <= 0 || srcH <= 0) {
    throw new Error('Could not read screenshot dimensions.');
  }

  const clampedXmin = Math.max(0, Math.min(0.95, box.xmin));
  const clampedYmin = Math.max(0, Math.min(0.95, box.ymin));
  const clampedXmax = Math.max(clampedXmin + 0.05, Math.min(1, box.xmax));
  const clampedYmax = Math.max(clampedYmin + 0.05, Math.min(1, box.ymax));

  const sx = Math.floor(clampedXmin * srcW);
  const sy = Math.floor(clampedYmin * srcH);
  const sw = Math.max(1, Math.min(srcW - sx, Math.round((clampedXmax - clampedXmin) * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.round((clampedYmax - clampedYmin) * srcH)));

  const maxOutWidth = 900;
  const scale = Math.min(1, maxOutWidth / sw);
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create cover crop.');

  // Fill soft cream backdrop for transparent PNG crops.
  ctx.fillStyle = '#FFFDF8';
  ctx.fillRect(0, 0, dw, dh);
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Could not encode cover image.'))),
      'image/jpeg',
      0.86,
    );
  });

  return new File([blob], fileName, { type: 'image/jpeg' });
}

export async function cropCoverFromFile(file: File, box: CoverBox): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    return await cropCoverFromBitmap(bitmap, box, 'cover.jpg');
  } finally {
    bitmap.close();
  }
}

export async function cropCoverFromUrl(signedUrl: string, box: CoverBox): Promise<File> {
  const res = await fetch(signedUrl);
  if (!res.ok) throw new Error('Could not load screenshot for cropping.');
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);
  try {
    return await cropCoverFromBitmap(bitmap, box, 'cover.jpg');
  } finally {
    bitmap.close();
  }
}

export async function prepareCoverUpload(file: File): Promise<File> {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error('Use a JPG, PNG, or WebP cover image.');
  }
  if (file.size > MAX_COVER_BYTES) {
    throw new Error('Cover image must be smaller than 5 MB.');
  }

  const bitmap = await createImageBitmap(file);
  try {
    const maxWidth = 1000;
    const scale = Math.min(1, maxWidth / Math.max(bitmap.width, 1));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare cover image.');
    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error('Could not encode cover image.'))),
        'image/jpeg',
        0.86,
      );
    });

    return new File([blob], 'cover.jpg', { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}
